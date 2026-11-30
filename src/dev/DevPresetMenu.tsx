// The dev server's list of preset scenes for manual tests.
import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { DEV_PRESETS, type DevPreset } from './presets';

/**
 * A panel next to the left toolbar listing the presets; picking one loads it (replacing the scene). Esc or a click
 * outside it closes it, e.g. on another toolbar button; its own toolbar button toggles it instead.
 * `error` is shown when a preset couldn't be loaded, and the panel stays open.
 */
export const DevPresetMenu: React.FC<{ onPick: (preset: DevPreset) => void; onClose: () => void; error?: string | null }> = ({ onPick, onClose, error }) => {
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
          <p className="text-[11px] text-slate-500">Dev server only. Loading one replaces the scene.</p>
        </div>
        <button type="button" aria-label="Close dev presets" onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
      </div>
      {error && <p role="alert" className="mb-2 rounded-md bg-rose-50 p-2 text-[11px] text-rose-700">{error}</p>}
      <ul className="max-h-[60vh] space-y-1 overflow-y-auto">
        {DEV_PRESETS.map(preset => (
          <li key={preset.id}>
            <button type="button" onClick={() => onPick(preset)} className="w-full rounded-md px-2 py-1.5 text-left hover:bg-amber-50">
              <span className="block text-[12px] font-medium text-slate-800">{preset.name}</span>
              <span className="block text-[11px] text-slate-500">{preset.description}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};
