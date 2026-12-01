// The notices of the saved project (#56): the offer to continue it when the app opens, a save, and a problem. Styled
// like the other notices in the notice column (DraftNotice, EngineUnavailableNotice, SimulationProgressCard).
import React, { useEffect, useRef } from 'react';
import { Cloud, CloudOff, History, X } from 'lucide-react';
import { DRAFT_NOTICE_DURATION_MS } from './DraftNotice';

/** How long the "saved" notice stays: it only confirms, so shorter than the others. */
export const PROJECT_SAVED_NOTICE_DURATION_MS = 3000;

/** "Continue where you left off": shown when the app opens and a project is saved; stays until answered. */
export const ContinueProjectNotice: React.FC<{ savedAt: string; onContinue: () => void; onStartNew: () => void }> = ({ savedAt, onContinue, onStartNew }) => {
  const when = new Date(savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <aside className="model-project-notice w-full rounded-xl border border-slate-200 bg-white p-3 shadow-lg" role="dialog" aria-label="Continue where you left off">
      <div className="flex items-start gap-2.5">
        <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100">
          <History className="h-3.5 w-3.5 text-slate-500" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-semibold text-slate-900">Continue where you left off?</div>
          <p className="mt-0.5 text-[11px] leading-4 text-slate-500">Your project was saved {when}. Results come back when you run again. Starting new replaces it at your next run.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={onContinue} className="h-7 rounded-md bg-slate-900 px-2.5 text-[11px] font-semibold text-white hover:bg-slate-700">Continue</button>
            <button type="button" onClick={onStartNew} className="h-7 rounded-md border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900">Start new</button>
          </div>
        </div>
      </div>
    </aside>
  );
};

/**
 * A short notice about the project: "saved" confirms a save and goes after a few seconds; "problem" (a save that didn't
 * work, or a project that couldn't be opened) stays as long as the draft notices. Remount it (new `key`) to show another.
 */
export const ProjectNotice: React.FC<{ tone: 'saved' | 'problem'; message: string; onDismiss: () => void }> = ({ tone, message, onDismiss }) => {
  // The latest onDismiss, so the parent re-rendering with a new function doesn't restart the timer.
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  useEffect(() => {
    const timer = window.setTimeout(() => onDismissRef.current(), tone === 'saved' ? PROJECT_SAVED_NOTICE_DURATION_MS : DRAFT_NOTICE_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [tone]);

  return (
    <aside className="model-project-notice w-full rounded-xl border border-slate-200 bg-white p-3 shadow-lg" role="status">
      {/* Centred: the message is often one line, shorter than the ✕ button. */}
      <div className="flex items-center gap-2.5">
        <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100">
          {tone === 'saved' ? <Cloud className="h-3.5 w-3.5 text-emerald-600" /> : <CloudOff className="h-3.5 w-3.5 text-slate-500" />}
        </div>
        <p className="min-w-0 flex-1 text-[12px] leading-4 text-slate-800">{message}</p>
        <button type="button" onClick={onDismiss} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Dismiss"><X className="h-4 w-4" /></button>
      </div>
    </aside>
  );
};
