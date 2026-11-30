// The dev server's list of preset scenes for manual tests.
import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { DEV_PRESETS, DEV_SNAPSHOT_PRESETS, type DevPreset, type DevSnapshotPreset } from './presets';
import { setDesignTreeSettings, useDesignTreeSettings, type DesignTreeSettings } from '../components/model/designTreeSettings';

/** One row of choices for a design history setting; the chosen one is pressed. */
const Choice = <K extends keyof DesignTreeSettings>({ label, setting, options }: {
  label: string; setting: K; options: Array<[DesignTreeSettings[K], string]>;
}) => {
  const settings = useDesignTreeSettings();
  return (
    <div className="flex items-center justify-between gap-2" role="group" aria-label={label}>
      <span className="text-[11px] text-slate-600">{label}</span>
      <div className="flex gap-1">
        {options.map(([value, text]) => (
          <button key={value} type="button" aria-pressed={settings[setting] === value}
            onClick={() => setDesignTreeSettings({ [setting]: value } as Partial<DesignTreeSettings>)}
            className={`rounded px-1.5 py-0.5 text-[11px] ${settings[setting] === value ? 'bg-amber-100 font-semibold text-amber-900' : 'text-slate-600 hover:bg-slate-100'}`}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
};

/**
 * A panel next to the left toolbar listing the presets; picking one loads it (replacing the scene). Esc or a click
 * outside it closes it, e.g. on another toolbar button; its own toolbar button toggles it instead.
 * `error` is shown when a preset couldn't be loaded, and the panel stays open.
 */
export const DevPresetMenu: React.FC<{
  onPick: (preset: DevPreset) => void;
  /** Opens a preset design history like Open snapshot. */
  onPickSnapshot?: (preset: DevSnapshotPreset) => void;
  onClose: () => void;
  error?: string | null;
}> = ({ onPick, onPickSnapshot, onClose, error }) => {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } };
    const outside = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (panel.current?.contains(target) || target?.closest?.('[aria-label="Dev presets"]')) return;
      onClose();
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', outside, true);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', outside, true); };
  }, [onClose]);

  return (
    <div ref={panel} role="dialog" aria-label="Dev presets" className="absolute left-16 top-1/2 z-50 w-80 -translate-y-1/2 rounded-lg border border-amber-300 bg-white p-3 shadow-xl">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <h2 className="text-[13px] font-semibold text-slate-900">Dev presets</h2>
          <p className="text-[11px] text-slate-500">Dev server only. Loading one replaces the scene; a design history also replaces the history.</p>
        </div>
        <button type="button" aria-label="Close dev presets" onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
      </div>
      {error && <p role="alert" className="mb-2 rounded-md bg-rose-50 p-2 text-[11px] text-rose-700">{error}</p>}
      <ul className="max-h-[60vh] space-y-1 overflow-y-auto">
        
        {onPickSnapshot && DEV_SNAPSHOT_PRESETS.length > 0 && <li className="px-2 pt-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Design histories</li>}
        {onPickSnapshot && DEV_SNAPSHOT_PRESETS.map(preset => (
          <li key={`snapshot-${preset.id}`}>
            <button type="button" onClick={() => onPickSnapshot(preset)} className="w-full rounded-md px-2 py-1.5 text-left hover:bg-amber-50">
              <span className="block text-[12px] font-medium text-slate-800">{preset.name}</span>
              <span className="block text-[11px] text-slate-500">{preset.description}</span>
            </button>
          </li>
        ))}
        {onPickSnapshot && DEV_SNAPSHOT_PRESETS.length > 0 && <li className="px-2 pt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Scenes</li>}
        {DEV_PRESETS.map(preset => (
          <li key={preset.id}>
            <button type="button" onClick={() => onPick(preset)} className="w-full rounded-md px-2 py-1.5 text-left hover:bg-amber-50">
              <span className="block text-[12px] font-medium text-slate-800">{preset.name}</span>
              <span className="block text-[11px] text-slate-500">{preset.description}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2 space-y-1.5 border-t border-slate-200 pt-2">
        <h3 className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Design history drawing</h3>
        <Choice label="Connectors" setting="connectors" options={[['curve', 'Curve'], ['elbow', 'Elbow']]} />
        <Choice label="Branches" setting="branches" options={[['below', 'Below'], ['alternating', 'Alternating'], ['balanced', 'Balanced']]} />
      </div>
    </div>
  );
};
