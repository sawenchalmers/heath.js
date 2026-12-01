// A short notice about drafts in the design history (#125), e.g. that changes were kept as a draft.
import React, { useEffect, useRef } from 'react';
import { GitBranch, X } from 'lucide-react';

/** How long a draft notice stays before it dismisses itself; longer when it offers Undo. */
export const DRAFT_NOTICE_DURATION_MS = 5000;
export const DRAFT_NOTICE_WITH_UNDO_DURATION_MS = 8000;

/**
 * Tells the user what happened to a draft (#125): changes kept as a draft, an earlier draft replaced, a draft
 * discarded. With `onUndo`, it offers the way back while undo still works. It reports one moment, so it dismisses
 * itself after a few seconds; remount it (new `key`) to show another. Placed where the engine notice is; the two don't
 * come up together.
 */
export const DraftNotice: React.FC<{ message: string; onDismiss: () => void; onUndo?: () => void }> = ({ message, onDismiss, onUndo }) => {
  // The latest onDismiss, so the parent re-rendering with a new function doesn't restart the timer.
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  useEffect(() => {
    const timer = window.setTimeout(() => onDismissRef.current(), onUndo ? DRAFT_NOTICE_WITH_UNDO_DURATION_MS : DRAFT_NOTICE_DURATION_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the duration is set once, when the notice appears
  }, []);

  return (
    // Above dialogs (z-50), so a draft discarded from the design history shows its notice there.
    <aside className="model-draft-notice absolute z-[60] w-[296px] rounded-xl border border-slate-200 bg-white p-3 shadow-lg" role="status">
      <div className="flex items-start gap-2.5">
        <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100">
          <GitBranch className="h-3.5 w-3.5 text-slate-500" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] leading-4 text-slate-800">{message}</p>
          {onUndo && <button type="button" onClick={onUndo} className="mt-1 text-[11px] font-semibold text-blue-700 hover:underline">Undo</button>}
        </div>
        <button type="button" onClick={onDismiss} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Dismiss"><X className="h-4 w-4" /></button>
      </div>
    </aside>
  );
};
