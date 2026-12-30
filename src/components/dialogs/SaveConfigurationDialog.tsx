import React, { useEffect, useRef, useState } from 'react';
import { Play, Save, X } from 'lucide-react';
import { STUDY_EXPLANATIONS } from '../../config/explanations';
import { InfoPopover } from '../InfoPopover';

interface SaveConfigurationDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (name: string, includeContextShade: boolean) => Promise<void>;
  /**
   * The current option, when the scene has no changes on it: its studies then run again on the option itself (#125).
   * `ran` says when it was last simulated (as people read it, e.g. "1 Dec, 10:20"), and whether that was before a
   * snapshot it was opened from, whose results aren't kept. Its name can be changed here. `ranWithContextShade` is the
   * setting its results have, if it has any: running with the other one makes a new option (#180).
   */
  rerunOf?: { name: string; ran?: { at: string; beforeSnapshot: boolean }; ranWithContextShade?: boolean };
  /** The name a new option gets if none is typed, e.g. "Design 03". */
  defaultName?: string;
  /** The name of the building the studies simulate: the selected one, or the first with none selected (#126). */
  studiedBuildingName?: string;
  /** The current option's setting for the context buildings' shade: the checkbox starts with it (#180). */
  contextShade?: boolean;
  /** Whether the context buildings are hidden in the 3D view; their shade is then left out. */
  contextHidden?: boolean;
}

/** Run studies: a new design option, or, with `rerunOf`, the current option again unless its context shade is changed; the name is filled in and can be changed. */
export const SaveConfigurationDialog: React.FC<SaveConfigurationDialogProps> = ({
  isOpen,
  onClose,
  onSave,
  rerunOf: unchangedOption,
  defaultName = '',
  studiedBuildingName,
  contextShade = true,
  contextHidden = false,
}) => {
  const [contextShadeWanted, setContextShadeWanted] = useState(contextShade);
  const includeContextShade = contextShadeWanted && !contextHidden;
  /** The option that runs again with this shade setting; undefined if the run makes a new option. */
  const optionToRerun = (withContextShade: boolean) =>
    unchangedOption && (unchangedOption.ranWithContextShade ?? withContextShade) === withContextShade ? unchangedOption : undefined;
  /** The name filled in for this shade setting: the option's own when it runs again, otherwise the next default. */
  const nameFor = (withContextShade: boolean) => optionToRerun(withContextShade)?.name ?? defaultName;
  const rerunOf = optionToRerun(includeContextShade);
  const fallbackName = nameFor(includeContextShade);
  const openingName = nameFor(contextShade && !contextHidden);
  const [configName, setConfigName] = useState(fallbackName);
  // Filled in each time the dialog opens (not while it's open): the option's name for a rerun, otherwise the next default,
  // and the option's shade setting.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen && !wasOpen.current) {
      setConfigName(openingName);
      setContextShadeWanted(contextShade);
    }
    wasOpen.current = isOpen;
  }, [isOpen, openingName, contextShade]);

  // Esc closes the dialog, and nothing behind it reacts, e.g. by deselecting the building. On the document, so an open
  // info box (which listens on the window) gets Esc first and closes on its own.
  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', closeOnEscape, true);
    return () => document.removeEventListener('keydown', closeOnEscape, true);
  }, [isOpen, onClose]);

  /** Change the shade setting; a name that wasn't changed follows, as the run may now make a new option. */
  const handleContextShadeChange = (wanted: boolean) => {
    setContextShadeWanted(wanted);
    if (configName === fallbackName) setConfigName(nameFor(wanted));
  };

  /** Start the run with the name given, or the filled-in one if the field was emptied. */
  const handleSave = () => {
    const name = configName.trim() || fallbackName;
    if (!name) return;
    onClose();
    void onSave(name, includeContextShade).catch((error) => {
      console.error('Failed to save and run configuration:', error);
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSave();
    }
  };

  if (!isOpen) return null;

  const title = rerunOf ? (rerunOf.ran ? `Run “${rerunOf.name}” again` : `Run “${rerunOf.name}”`) : 'Save and run studies';
  /** What running the option again means: when it was simulated, and what Run does. */
  const rerunText = !unchangedOption ? '' : !unchangedOption.ran
    ? 'Not simulated yet. Run to simulate this option, or change the design to make a new option.'
    // Results aren't kept in saved work, so an option opened from it has none to replace.
    : `Previously simulated on ${unchangedOption.ran.at}. Run again to ${unchangedOption.ran.beforeSnapshot ? 'restore' : 'replace'} results.`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/15 backdrop-blur-sm"
      // A press outside the dialog closes it. On press, not click, so a drag that starts inside (e.g. selecting text) doesn't.
      onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}
    >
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
          <div className="text-[11px] leading-4 text-slate-700">
            <div className="mb-1 font-medium text-slate-600">Active studies</div>
            <ul className="list-disc space-y-1 pl-4">
              <li>
                Daylight <InfoPopover subject="Daylight" text={STUDY_EXPLANATIONS.daylight} />
                <label className={`mt-1 flex items-center gap-2 ${contextHidden ? 'cursor-not-allowed text-slate-400' : 'cursor-pointer'}`}>
                  <input type="checkbox" checked={includeContextShade} disabled={contextHidden} onChange={(e) => handleContextShadeChange(e.target.checked)} />
                  Include shade from context buildings{contextHidden && ' (hidden in the 3D view)'}
                </label>
              </li>
              <li>Energy <InfoPopover subject="Energy" text={STUDY_EXPLANATIONS.energy} /></li>
              <li>Embodied carbon <InfoPopover subject="Embodied carbon" text={STUDY_EXPLANATIONS.embodiedCarbon} /></li>
            </ul>
          </div>
          {unchangedOption && (
            // Invisible rather than removed when the run makes a new option, so the dialog keeps its size when the checkbox changes.
            <p className={`text-[11px] leading-4 text-slate-600 ${rerunOf ? '' : 'invisible'}`} aria-hidden={!rerunOf}>{rerunText}</p>
          )}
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
