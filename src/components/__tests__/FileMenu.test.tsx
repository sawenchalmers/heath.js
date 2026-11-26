import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FileMenu } from '../FileMenu';
import { ImportConfigDialog } from '../dialogs/ImportConfigDialog';

describe('FileMenu', () => {
  it('keeps snapshots and geometry apart, runs each action and closes', () => {
    const props = { hasBuildings: true, onOpenSnapshot: vi.fn(), onDownloadSnapshot: vi.fn(), onImportGeometry: vi.fn(), onExportGeometry: vi.fn() };
    render(<FileMenu {...props} />);
    const choose = (label: string) => { fireEvent.click(screen.getByRole('button', { name: 'File' })); fireEvent.click(screen.getByText(label)); };
    choose('Open snapshot…'); choose('Download snapshot'); choose('Import geometry…'); choose('Export geometry');
    for (const handler of [props.onOpenSnapshot, props.onDownloadSnapshot, props.onImportGeometry, props.onExportGeometry]) expect(handler).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('offers Export geometry only when there are buildings', () => {
    render(<FileMenu hasBuildings={false} onOpenSnapshot={vi.fn()} onDownloadSnapshot={vi.fn()} onImportGeometry={vi.fn()} onExportGeometry={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'File' }));
    expect(screen.getByText('Export geometry').closest('button')).toBeDisabled();
  });
});

describe('ImportConfigDialog, opening a snapshot', () => {
  /** Choose `content` as a file in the dialog's hidden file input. */
  const chooseFile = (container: HTMLElement, content: string, name: string) => {
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([content], name, { type: 'application/json' })] } });
  };

  it('passes the file\'s JSON on, and shows why when it can\'t be used', async () => {
    const onImport = vi.fn(() => { throw new Error('Design option 1: missing its id.'); });
    const { container } = render(<ImportConfigDialog isOpen onClose={vi.fn()} onImport={onImport} title="Open snapshot" formats={['A heath.js snapshot (.heath.json)']} />);
    expect(screen.getByText('Open snapshot')).toBeInTheDocument();
    chooseFile(container, '{ "format": "heath-session" }', 'design.heath.json');
    expect(await screen.findByText('Design option 1: missing its id.')).toBeInTheDocument();
    expect(onImport).toHaveBeenCalledWith({ format: 'heath-session' });
    chooseFile(container, 'not json', 'notes.json');
    expect(await screen.findByText('"notes.json" isn\'t readable JSON.')).toBeInTheDocument();
  });
});
