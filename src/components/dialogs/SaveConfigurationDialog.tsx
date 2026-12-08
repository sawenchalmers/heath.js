import React, { useEffect, useRef, useState } from 'react';
import { Play, Save, X } from 'lucide-react';

interface SaveConfigurationDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
  /**
   * The current option, when the scene has no changes on it: its studies then run again on the option itself (#125).
   * `ran` says when it was last simulated (as people read it, e.g. "1 Dec, 10:20"), and whether that was before a
   * snapshot it was opened from, whose results aren't kept. Its name can be changed here.
   */
  rerunOf?: { name: string; ran?: { at: string; beforeSnapshot: boolean } };
  /** The name a new option gets if none is typed, e.g. "Design 03". */
  defaultName?: string;
  /** The name of the building the studies simulate: the selected one, or the first with none selected (#126). */
  studiedBuildingName?: string;
}

/** Run studies: a new design option, or, with `rerunOf`, the current option again; the name is filled in and can be changed. */
export const SaveConfigurationDialog: React.FC<SaveConfigurationDialogProps> = ({
  isOpen,
  onClose,
  onSave,
  rerunOf,
  defaultName = '',
  studiedBuildingName,
}) => {
  const fallbackName = rerunOf ? rerunOf.name : defaultName;
  const [configName, setConfigName] = useState(fallbackName);
  // Filled in each time the dialog opens (not while it's open): the option's name for a rerun, otherwise the next default.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen && !wasOpen.current) setConfigName(fallbackName);
    wasOpen.current = isOpen;
  }, [isOpen, fallbackName]);

  /** Start the run with the name given, or the filled-in one if the field was emptied. */
  const handleSave = () => {
    const name = configName.trim() || fallbackName;
    if (!name) return;
    onClose();
    void onSave(name).catch((error) => {
      console.error('Failed to save and run configuration:', error);
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSave();
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  if (!isOpen) return null;

  const title = rerunOf ? (rerunOf.ran ? `Run “${rerunOf.name}” again` : `Run “${rerunOf.name}”`) : 'Save and run studies';
  /** What running the option again means: when it was simulated, and what Run does. */
  const rerunText = !rerunOf ? '' : !rerunOf.ran
    ? 'Not simulated yet. Run to simulate this option, or change the design to make a new option.'
    : rerunOf.ran.beforeSnapshot
      ? `Simulated on ${rerunOf.ran.at}, before it was saved; saved work doesn't keep results. Run again to bring them back, or change the design to make a new option.`
      : `Already simulated on ${rerunOf.ran.at}. Run again to replace its results, or change the design to make a new option.`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/15 backdrop-blur-sm">
      <div className="mx-4 w-full max-w-sm rounded-xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-[13px] font-semibold text-slate-900">{title}</h2>
          <button
            onClick={onClose}
            className="rounded p-1 text-slate-500 hover:bg-slate-100"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="space-y-3 p-4">
          {rerunOf && <p className="text-[11px] leading-4 text-slate-600">{rerunText}</p>}
          <div>
            <label htmlFor="run-option-name" className="mb-1.5 block text-[11px] font-medium text-slate-600">
              {rerunOf ? 'Option name' : 'Design name'}
            </label>
            <input
              id="run-option-name"
              type="text"
              value={configName}
              onChange={(e) => setConfigName(e.target.value)}
              onKeyDown={handleKeyDown}
              onFocus={(e) => e.target.select()}
              placeholder={fallbackName}
              className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-[12px] text-slate-800 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              autoFocus
            />
          </div>

          {studiedBuildingName && (
            <p className="text-[11px] leading-4 text-slate-700">Selected building: “{studiedBuildingName}”</p>
          )}
          <div className="text-[11px] leading-4 text-slate-500">
            Daylight and energy run in parallel. Each result appears as soon as it is ready.
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-4 py-3">
          <button
            onClick={onClose}
            className="h-8 rounded-md px-3 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!configName.trim() && !fallbackName}
            className="flex h-8 items-center gap-1.5 rounded-md bg-blue-600 px-3 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {rerunOf ? <Play className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            <span>{rerunOf ? 'Run' : 'Save and run'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
