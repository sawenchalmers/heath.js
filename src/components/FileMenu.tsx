// The File menu: snapshots (heath.js's own files) and geometry (for other tools), apart.
import React, { useEffect, useRef, useState } from 'react';
import { Download, FileJson, FolderOpen, Upload } from 'lucide-react';

interface FileMenuProps {
  disabled?: boolean;
  hasBuildings: boolean;
  onOpenSnapshot: () => void;
  onDownloadSnapshot: () => void;
  onImportGeometry: () => void;
  onExportGeometry: () => void;
}

/** One menu item: an icon, a label and a line saying what it does. */
const Item = ({ icon: Icon, label, hint, shortcut, onClick, disabled }: { icon: React.ElementType; label: string; hint: string; shortcut?: string; onClick: () => void; disabled?: boolean }) => (
  <button type="button" role="menuitem" onClick={onClick} disabled={disabled}
    className="flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40">
    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
    <span className="min-w-0 flex-1"><span className="block text-[12px] font-medium text-slate-800">{label}</span><span className="block text-[11px] text-slate-500">{hint}</span></span>
    {shortcut && <span className="shrink-0 text-[10px] text-slate-400">{shortcut}</span>}
  </button>
);

/** A toolbar button opening the File menu; opening a file goes through the same file dialog for snapshots and geometry. */
export const FileMenu: React.FC<FileMenuProps> = ({ disabled, hasBuildings, onOpenSnapshot, onDownloadSnapshot, onImportGeometry, onExportGeometry }) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // The menu takes focus, closes on a click outside, and Esc returns focus to its button.
  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopImmediatePropagation();
      setOpen(false);
      button.current?.focus();
    };
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', outside, true);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', outside, true); };
  }, [open]);

  /** Run a menu action and close the menu. */
  const pick = (action: () => void) => () => { setOpen(false); action(); };

  return (
    <div className="relative" ref={root}>
      <button ref={button} type="button" aria-label="File" title="File" aria-haspopup="menu" aria-expanded={open} disabled={disabled}
        onClick={() => setOpen(!open)}
        className={`model-tool relative flex h-10 w-10 items-center justify-center rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${open ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}>
        <FolderOpen className="h-[18px] w-[18px]" />
      </button>
      {open && (
        <div role="menu" aria-label="File" className="absolute left-12 top-0 z-50 w-72 rounded-lg border border-slate-200 bg-white p-2 shadow-xl">
          <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Snapshot</div>
          <Item icon={FolderOpen} label="Open snapshot…" hint="Opens a .heath.json file: its buildings, design options and view. You can undo it." onClick={pick(onOpenSnapshot)} />
          <Item icon={Download} label="Download snapshot" hint="Saves everything you have now as a .heath.json file. Results aren't included." onClick={pick(onDownloadSnapshot)} />
          <div className="my-1.5 h-px bg-slate-200" />
          <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Geometry</div>
          <Item icon={Upload} label="Import geometry…" hint="Buildings from Rhino, Grasshopper or a script. Replaces your buildings; you can undo it." shortcut="I" onClick={pick(onImportGeometry)} />
          <Item icon={FileJson} label="Export geometry" hint="Your buildings as a file for Rhino or Grasshopper." shortcut="Ctrl+E" onClick={pick(onExportGeometry)} disabled={!hasBuildings} />
        </div>
      )}
    </div>
  );
};
