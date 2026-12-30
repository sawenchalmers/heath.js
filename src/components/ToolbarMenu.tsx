// A button in the left toolbar that opens a small menu beside it, e.g. File and Context.
import React, { useEffect, useRef, useState } from 'react';

interface ToolbarMenuProps {
  label: string;
  icon: React.ElementType;
  disabled?: boolean;
  /** The menu's items, given a function that closes the menu. */
  children: (close: () => void) => React.ReactNode;
}

/** The menu takes the focus, closes on a click outside, and Esc returns the focus to its button. */
export const ToolbarMenu: React.FC<ToolbarMenuProps> = ({ label, icon: Icon, disabled, children }) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)')?.focus();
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

  return (
    <div className="relative" ref={root}>
      <button ref={button} type="button" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} disabled={disabled}
        onClick={() => setOpen(!open)}
        className={`model-tool relative flex h-10 w-10 items-center justify-center rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${open ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}>
        <Icon className="h-[18px] w-[18px]" />
      </button>
      {open && (
        <div role="menu" aria-label={label} className="absolute left-12 top-0 z-50 w-72 rounded-lg border border-slate-200 bg-white p-2 shadow-xl">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
};
