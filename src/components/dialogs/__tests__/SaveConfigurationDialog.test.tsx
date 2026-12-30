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
    expect(onSave).toHaveBeenLastCalledWith('Design 03', true);

    rerender(<SaveConfigurationDialog isOpen={false} onClose={vi.fn()} onSave={onSave} defaultName="Design 03" />);
    rerender(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={onSave} defaultName="Design 03" />);
    fireEvent.change(screen.getByLabelText('Design name'), { target: { value: ' Taller ' } });
    fireEvent.click(screen.getByRole('button', { name: /Save and run/ }));
    expect(onSave).toHaveBeenLastCalledWith('Taller', true);

    rerender(<SaveConfigurationDialog isOpen={false} onClose={vi.fn()} onSave={onSave} defaultName="Design 03" />);
    rerender(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={onSave} defaultName="Design 03" />);
    fireEvent.change(screen.getByLabelText('Design name'), { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: /Save and run/ }));
    expect(onSave).toHaveBeenLastCalledWith('Design 03', true);
  });

  it('runs the current option again with its own name, which can be changed', () => {
    const onSave = vi.fn(() => Promise.resolve());
    render(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={onSave} rerunOf={{ name: '5 floors', runsAgainWith: () => true, ran: { at: '1 Dec, 10:20', beforeSnapshot: false } }} />);
    expect(screen.getByText('Run “5 floors” again')).toBeInTheDocument();
    expect(screen.getByText('Previously simulated on 1 Dec, 10:20. Run again to replace results.')).toBeInTheDocument();
    expect(screen.getByLabelText('Option name')).toHaveValue('5 floors');
    fireEvent.change(screen.getByLabelText('Option name'), { target: { value: 'Five floors' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(onSave).toHaveBeenCalledWith('Five floors', true);
  });

  it('says when an option opened from a snapshot was simulated, and that running restores its results', () => {
    render(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={vi.fn(() => Promise.resolve())} rerunOf={{ name: '5 floors', runsAgainWith: () => true, ran: { at: '1 Dec, 10:20', beforeSnapshot: true } }} />);
    expect(screen.getByText('Previously simulated on 1 Dec, 10:20. Run again to restore results.')).toBeInTheDocument();
  });

  it('says "Run" rather than "again" for an option that never ran, so the baseline can be renamed on its first run', () => {
    const onSave = vi.fn(() => Promise.resolve());
    render(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={onSave} rerunOf={{ name: 'Baseline', runsAgainWith: () => true }} />);
    expect(screen.getByText('Run “Baseline”')).toBeInTheDocument();
    expect(screen.getByText(/^Not simulated yet/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Option name'), { target: { value: 'Existing block' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(onSave).toHaveBeenCalledWith('Existing block', true);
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

  it('makes a new option when an option that ran gets the other shade setting', () => {
    const onSave = vi.fn(() => Promise.resolve());
    render(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={onSave} defaultName="Design 03" rerunOf={{ name: '5 floors', runsAgainWith: shade => shade }} />);
    const checkbox = screen.getByRole('checkbox', { name: 'Include shade from context buildings' });
    const rerunText = screen.getByText(/^Not simulated yet/);
    expect(checkbox).toBeChecked();
    expect(rerunText).toHaveAttribute('aria-hidden', 'false');
    fireEvent.click(checkbox);
    expect(rerunText).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Save and run studies')).toBeInTheDocument();
    expect(screen.getByLabelText('Design name')).toHaveValue('Design 03');
    fireEvent.click(checkbox);
    expect(screen.getByLabelText('Option name')).toHaveValue('5 floors');
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: /Save and run/ }));
    expect(onSave).toHaveBeenCalledWith('Design 03', false);
  });

  it('keeps the name of an option that hasn\'t run, whichever shade setting it gets', () => {
    render(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={vi.fn(() => Promise.resolve())} defaultName="Design 03" rerunOf={{ name: 'Baseline', runsAgainWith: () => true }} />);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByLabelText('Option name')).toHaveValue('Baseline');
  });

  it('leaves the shade out while the context buildings are hidden', () => {
    const onSave = vi.fn(() => Promise.resolve());
    render(<SaveConfigurationDialog isOpen onClose={vi.fn()} onSave={onSave} defaultName="Design 03" rerunOf={{ name: '5 floors', runsAgainWith: shade => shade }} contextHidden />);
    const checkbox = screen.getByRole('checkbox', { name: 'Include shade from context buildings (hidden in the 3D view)' });
    expect(checkbox).toBeDisabled();
    expect(checkbox).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /Save and run/ }));
    expect(onSave).toHaveBeenCalledWith('Design 03', false);
  });

  it('closes on Esc, after an open info box, and on a press outside, but not inside', () => {
    const onClose = vi.fn();
    const behind = vi.fn();
    window.addEventListener('keydown', behind);
    render(<SaveConfigurationDialog isOpen onClose={onClose} onSave={vi.fn(() => Promise.resolve())} defaultName="Design 03" />);
    fireEvent.click(screen.getByRole('button', { name: 'About Daylight' }));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(behind).not.toHaveBeenCalled();
    window.removeEventListener('keydown', behind);

    fireEvent.mouseDown(screen.getByText('Active studies'));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(document.querySelector('.fixed.inset-0') as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
