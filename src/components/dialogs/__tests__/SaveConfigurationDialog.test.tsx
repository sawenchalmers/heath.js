import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SaveConfigurationDialog } from '../SaveConfigurationDialog';

describe('SaveConfigurationDialog', () => {
  it('fills in a default name for a new option, which can be kept, changed or emptied', () => {
    const onSave = vi.fn(() => Promise.resolve());
    const { rerender } = render(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={onSave} defaultName="Design 03" />);
    expect(screen.getByText('Save and run studies')).toBeInTheDocument();
    expect(screen.getByLabelText('Design name')).toHaveValue('Design 03');
    fireEvent.click(screen.getByRole('button', { name: /Save and run/ }));
    expect(onSave).toHaveBeenLastCalledWith('Design 03');

    rerender(<SaveConfigurationDialog isOpen={false} onClose={vi.fn()} onSave={onSave} defaultName="Design 03" />);
    rerender(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={onSave} defaultName="Design 03" />);
    fireEvent.change(screen.getByLabelText('Design name'), { target: { value: ' Taller ' } });
    fireEvent.click(screen.getByRole('button', { name: /Save and run/ }));
    expect(onSave).toHaveBeenLastCalledWith('Taller');

    rerender(<SaveConfigurationDialog isOpen={false} onClose={vi.fn()} onSave={onSave} defaultName="Design 03" />);
    rerender(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={onSave} defaultName="Design 03" />);
    fireEvent.change(screen.getByLabelText('Design name'), { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: /Save and run/ }));
    expect(onSave).toHaveBeenLastCalledWith('Design 03');
  });

  it('runs the current option again with its own name, which can be changed', () => {
    const onSave = vi.fn(() => Promise.resolve());
    render(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={onSave} rerunOf={{ name: '5 floors', ran: { at: '1 Dec, 10:20', beforeSnapshot: false } }} />);
    expect(screen.getByText('Run “5 floors” again')).toBeInTheDocument();
    expect(screen.getByText('Already simulated on 1 Dec, 10:20. Run again to replace its results, or change the design to make a new option.')).toBeInTheDocument();
    expect(screen.getByLabelText('Option name')).toHaveValue('5 floors');
    fireEvent.change(screen.getByLabelText('Option name'), { target: { value: 'Five floors' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(onSave).toHaveBeenCalledWith('Five floors');
  });

  it('says when an option opened from a snapshot was simulated, and that its results are not kept', () => {
    render(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={vi.fn(() => Promise.resolve())} rerunOf={{ name: '5 floors', ran: { at: '1 Dec, 10:20', beforeSnapshot: true } }} />);
    expect(screen.getByText(/Simulated on 1 Dec, 10:20, before it was saved; saved work doesn't keep results/)).toBeInTheDocument();
  });

  it('says "Run" rather than "again" for an option that never ran, so the baseline can be renamed on its first run', () => {
    const onSave = vi.fn(() => Promise.resolve());
    render(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={onSave} rerunOf={{ name: 'Baseline' }} />);
    expect(screen.getByText('Run “Baseline”')).toBeInTheDocument();
    expect(screen.getByText(/^Not simulated yet/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Option name'), { target: { value: 'Existing block' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(onSave).toHaveBeenCalledWith('Existing block');
  });

  it('keeps a typed name while it is open, even if the default changes meanwhile', () => {
    const onSave = vi.fn(() => Promise.resolve());
    const { rerender } = render(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={onSave} defaultName="Design 03" />);
    fireEvent.change(screen.getByLabelText('Design name'), { target: { value: 'Taller' } });
    rerender(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={onSave} defaultName="Design 04" />);
    expect(screen.getByLabelText('Design name')).toHaveValue('Taller');
  });

  it('names the building the studies simulate', () => {
    render(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={vi.fn(() => Promise.resolve())} studiedBuildingName="Tower" />);
    expect(screen.getByText('Selected building: “Tower”')).toBeInTheDocument();
  });
});
