import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface ReplaceDraftDialogProps {
  /** The option whose earlier draft the change would replace. */
  optionName: string;
  /** Keep the change: the earlier draft is discarded (undoing the change brings it back). */
  onReplace: () => void;
  /** Undo the change: back on the option, with the earlier draft kept. */
  onCancel: () => void;
}

/**
 * Asks before a change replaces an option's earlier draft (#125, one draft per option): the change that starts a new
 * draft on an option that already has one. Undo brings the earlier draft back while you stay on the option.
 */
export const ReplaceDraftDialog: React.FC<ReplaceDraftDialogProps> = ({ optionName, onReplace, onCancel }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/15 backdrop-blur-sm"
    onKeyDown={e => { if (e.key === 'Escape') onCancel(); }}>
    <div role="alertdialog" aria-labelledby="replace-draft-title" className="mx-4 w-full max-w-sm rounded-xl border border-slate-200 bg-white shadow-xl">
      <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
        <AlertTriangle className="h-4 w-4 text-amber-600" />
        <h2 id="replace-draft-title" className="text-[13px] font-semibold text-slate-900">Replace the draft of “{optionName}”?</h2>
      </div>
      <p className="p-4 text-[11px] leading-4 text-slate-600">
        “{optionName}” has a draft from earlier. This change starts a new draft and replaces it. Undo brings the earlier
        draft back, as long as you stay on this option. To keep it, cancel and open the draft from the design history
        instead.
      </p>
      <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-4 py-3">
        <button onClick={onCancel} autoFocus className="h-8 rounded-md px-3 text-[11px] font-semibold text-slate-600 hover:bg-slate-100">
          Cancel
        </button>
        <button onClick={onReplace} className="h-8 rounded-md bg-rose-600 px-3 text-[11px] font-semibold text-white hover:bg-rose-700">
          Replace draft
        </button>
      </div>
    </div>
  </div>
);
