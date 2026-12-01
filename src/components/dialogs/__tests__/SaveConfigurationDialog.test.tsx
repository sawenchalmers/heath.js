import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SaveConfigurationDialog } from '../SaveConfigurationDialog';

describe('SaveConfigurationDialog', () => {
  it('asks for a name for a new option, and only runs once one is given', () => {
    const onSave = vi.fn(() => Promise.resolve());
    render(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={onSave} />);
    expect(screen.getByText('Save and run studies')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save and run/ })).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText(/Enter a name/), { target: { value: ' Taller ' } });
    fireEvent.click(screen.getByRole('button', { name: /Save and run/ }));
    expect(onSave).toHaveBeenCalledWith('Taller');
  });

  it('runs the current option again without asking for a name when it has no changes', () => {
    const onSave = vi.fn(() => Promise.resolve());
    render(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={onSave} rerunOf={{ name: '5 floors', ran: { at: '1 Dec, 10:20', beforeSnapshot: false } }} />);
    expect(screen.getByText('Run “5 floors” again')).toBeInTheDocument();
    expect(screen.getByText('Already simulated on 1 Dec, 10:20. Run again to replace its results, or change the design to make a new option.')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Enter a name/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(onSave).toHaveBeenCalledWith('5 floors');
  });

  it('says when an option opened from a snapshot was simulated, and that its results are not kept', () => {
    render(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={vi.fn(() => Promise.resolve())} rerunOf={{ name: '5 floors', ran: { at: '1 Dec, 10:20', beforeSnapshot: true } }} />);
    expect(screen.getByText(/Simulated on 1 Dec, 10:20, before this snapshot was saved; snapshots don't keep results/)).toBeInTheDocument();
  });

  it('says "Run" rather than "again" for an option that never ran', () => {
    render(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={vi.fn(() => Promise.resolve())} rerunOf={{ name: 'Baseline' }} />);
    expect(screen.getByText('Run “Baseline”')).toBeInTheDocument();
    expect(screen.getByText(/^Not simulated yet/)).toBeInTheDocument();
  });
});
