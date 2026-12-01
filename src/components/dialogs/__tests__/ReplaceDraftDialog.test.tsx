import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ReplaceDraftDialog } from '../ReplaceDraftDialog';

describe('ReplaceDraftDialog', () => {
  it('asks before replacing an earlier draft: Replace draft, or Cancel (also with Escape)', () => {
    const onReplace = vi.fn();
    const onCancel = vi.fn();
    render(<ReplaceDraftDialog optionName="5 floors" onReplace={onReplace} onCancel={onCancel} />);
    expect(screen.getByRole('alertdialog')).toHaveTextContent("“5 floors” has a draft from earlier");
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Undo brings the earlier draft back, as long as you stay on this option');
    fireEvent.click(screen.getByRole('button', { name: 'Replace draft' }));
    expect(onReplace).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});
