import type { SimulationTaskState } from '../components/model/SimulationProgressCard';

/** A study's duration for the progress panel: "3.2 s" under 10 s, "42 s" under a minute, then "2 min 5 s". */
export const formatSimulationDuration = (milliseconds: number): string => {
  const seconds = Math.max(0, milliseconds) / 1000;
  if (seconds < 9.95) return `${seconds.toFixed(1)} s`;
  const whole = Math.round(seconds);
  if (whole < 60) return `${whole} s`;
  return `${Math.floor(whole / 60)} min ${whole % 60} s`;
};

/** Whether any of the studies is still on its way (not yet complete, failed or skipped). */
export const isSimulationInProgress = (...tasks: SimulationTaskState[]): boolean =>
  tasks.some(task => task.status === 'preparing' || task.status === 'queued' || task.status === 'running');
