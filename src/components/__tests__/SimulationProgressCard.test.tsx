import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SimulationProgressCard } from '../model/SimulationProgressCard';
import { formatSimulationDuration } from '../../utils/simulationProgress';

describe('SimulationProgressCard', () => {
  it('shows daylight complete while energy remains running without redundant daylight messaging', () => {
    render(<SimulationProgressCard daylight={{ status: 'complete', message: 'Daylight results are ready.' }} energy={{ status: 'running', message: 'Solving zones…' }} onDismiss={() => undefined} />);
    expect(screen.getByText('Daylight results are ready.')).toBeInTheDocument();
    expect(screen.getByText('Solving zones…')).toBeInTheDocument();
    expect(screen.queryByText(/running daylight/i)).not.toBeInTheDocument();
  });

  it('retains partial failures with retry and dismiss actions', () => {
    const retry = vi.fn(); const dismiss = vi.fn();
    render(<SimulationProgressCard daylight={{ status: 'complete' }} energy={{ status: 'failed', message: 'Choose another construction.' }} onRetry={retry} onDismiss={dismiss} />);
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(retry).toHaveBeenCalledOnce(); expect(dismiss).toHaveBeenCalledOnce();
  });

  it('offers a Cancel button, and no close button, while either study is still on its way', () => {
    const dismiss = vi.fn();
    render(<SimulationProgressCard daylight={{ status: 'complete' }} energy={{ status: 'running' }} onDismiss={dismiss} />);
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(dismiss).toHaveBeenCalledOnce();
  });

  it("says in a small line whether the run is saved to the project; a failed save offers no retry of the studies", () => {
    const { rerender } = render(<SimulationProgressCard daylight={{ status: 'running' }} energy={{ status: 'running' }} projectSave="saving" onDismiss={() => undefined} />);
    expect(screen.getByText('Saving to your project…')).toBeInTheDocument();
    rerender(<SimulationProgressCard daylight={{ status: 'complete' }} energy={{ status: 'complete' }} projectSave="failed" onRetry={() => undefined} onDismiss={() => undefined} />);
    expect(screen.getByText(/Not saved/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  it('shows how long a completed study took under its status, and nothing while it runs', () => {
    const { rerender } = render(<SimulationProgressCard daylight={{ status: 'running', durationMs: 3200 }} energy={{ status: 'running' }} onDismiss={() => undefined} />);
    expect(screen.queryByText('3.2 s')).not.toBeInTheDocument();
    rerender(<SimulationProgressCard daylight={{ status: 'complete', durationMs: 3200 }} energy={{ status: 'running' }} onDismiss={() => undefined} />);
    expect(screen.getByText('3.2 s')).toBeInTheDocument();
  });

  it('shows the energy study\'s own time under its row', () => {
    render(<SimulationProgressCard daylight={{ status: 'complete', durationMs: 3200 }} energy={{ status: 'complete', durationMs: 42_400 }} onDismiss={() => undefined} />);
    expect(screen.getByText('3.2 s')).toBeInTheDocument();
    expect(screen.getByText('42 s')).toBeInTheDocument();
  });
});

describe('formatSimulationDuration', () => {
  it('gives tenths of a second under 10 s, whole seconds under a minute, then minutes and seconds', () => {
    expect(formatSimulationDuration(3240)).toBe('3.2 s');
    expect(formatSimulationDuration(9960)).toBe('10 s');
    expect(formatSimulationDuration(42_400)).toBe('42 s');
    expect(formatSimulationDuration(125_000)).toBe('2 min 5 s');
  });
});
