import React from 'react';
import { AlertCircle, Check, Cloud, CloudOff, Loader2, X } from 'lucide-react';
import { formatSimulationDuration, isSimulationInProgress } from '../../utils/simulationProgress';
import type { ProjectSaveState } from '../../services/savedProject';

/** How long the card stays once every study is done, before it fades out and closes. */
export const PROGRESS_CARD_LINGER_MS = 8000;
/** The fade before it closes; matches the card's `duration-200` transition. */
export const PROGRESS_CARD_FADE_MS = 200;

export type SimulationTaskStatus = 'preparing' | 'queued' | 'running' | 'complete' | 'failed' | 'skipped';

export interface SimulationTaskState {
  status: SimulationTaskStatus;
  message?: string;
  /** How long the study took, shown under "Complete". */
  durationMs?: number;
}


interface SimulationProgressCardProps {
  daylight: SimulationTaskState;
  energy: SimulationTaskState;
  /** Saving the run to the user's project, shown as a small line at the bottom; absent until the first save. */
  projectSave?: ProjectSaveState;
  /** Fading out, just before the card closes by itself. */
  fading?: boolean;
  onRetry?: () => void;
  onDismiss: () => void;
}

const TaskRow = ({ label, task }: { label: string; task: SimulationTaskState }) => {
  const done = task.status === 'complete' || task.status === 'skipped';
  const failed = task.status === 'failed';
  const duration = task.status === 'complete' ? task.durationMs : undefined;
  return (
    <div className="flex items-start gap-2.5 py-2.5">
      <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100">
        {done ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : failed ? <AlertCircle className="h-3.5 w-3.5 text-rose-600" /> : <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[12px] font-semibold text-slate-800">{label}</span>
          <span className={`text-[10px] font-semibold uppercase tracking-wide ${failed ? 'text-rose-600' : done ? 'text-emerald-600' : 'text-blue-600'}`}>{task.status}</span>
        </div>
        {(task.message || duration !== undefined) && (
          // The time sits under the status, on the message's line, so it adds no row of its own.
          <div className="mt-0.5 flex items-baseline justify-between gap-3">
            <p className="min-w-0 text-[11px] leading-4 text-slate-500">{task.message}</p>
            {duration !== undefined && <span className="shrink-0 text-[10px] leading-4 text-slate-500" title="From starting the study to showing its result">{formatSimulationDuration(duration)}</span>}
          </div>
        )}
      </div>
    </div>
  );
};

/** The small line at the bottom of the card saying whether the run is saved to the user's project. */
const ProjectSaveLine = ({ state }: { state: ProjectSaveState }) => (
  <p className="mt-1 flex items-center gap-1.5 border-t border-slate-100 pt-2 text-[10px] leading-4 text-slate-500" role="status">
    {state === 'saving' && <><Loader2 className="h-3 w-3 shrink-0 animate-spin" />Saving to your project…</>}
    {state === 'saved' && <><Cloud className="h-3 w-3 shrink-0 text-emerald-600" />Saved to your project</>}
    {state === 'failed' && <><CloudOff className="h-3 w-3 shrink-0 text-rose-600" />Not saved · download a snapshot to keep your progress</>}
  </p>
);

export const SimulationProgressCard: React.FC<SimulationProgressCardProps> = ({ daylight, energy, projectSave, fading = false, onRetry, onDismiss }) => {
  const hasFailure = daylight.status === 'failed' || energy.status === 'failed';
  const inProgress = isSimulationInProgress(daylight, energy);
  return (
    <aside className={`model-progress-card w-full rounded-xl border border-slate-200 bg-white p-3 shadow-lg transition-opacity duration-200 ${fading ? 'opacity-0' : 'opacity-100'}`} aria-live="polite">
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <div>
          <div className="text-[12px] font-semibold text-slate-900">Simulation progress</div>
          <div className="text-[10px] text-slate-500">Results appear as each study finishes.</div>
        </div>
        {inProgress
          ? <button type="button" onClick={onDismiss} className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900" title="Stop the studies that are running">Cancel</button>
          : <button type="button" onClick={onDismiss} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close" title="Close"><X className="h-4 w-4" /></button>}
      </div>
      <div className="divide-y divide-slate-100">
        <TaskRow label="Daylight" task={daylight} />
        <TaskRow label="Energy" task={energy} />
      </div>
      {hasFailure && onRetry && <button type="button" onClick={onRetry} className="mt-1 h-8 w-full rounded-md bg-slate-900 text-[11px] font-semibold text-white hover:bg-slate-700">Retry failed studies</button>}
      {projectSave && <ProjectSaveLine state={projectSave} />}
    </aside>
  );
};
