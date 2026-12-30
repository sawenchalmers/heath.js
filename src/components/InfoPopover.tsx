// An info icon that opens a small box with an explanation when clicked (#180; more of them come with #167).
import React, { useEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';

interface InfoPopoverProps {
  /** What it explains, e.g. "Daylight"; names the button for screen readers. */
  subject: string;
  text: string;
}

/** The box closes on another click on the icon, a click elsewhere, and Esc, which leaves a dialog around it open. */
export const InfoPopover: React.FC<InfoPopoverProps> = ({ subject, text }) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopImmediatePropagation();
      setOpen(false);
    };
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', outside, true);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', outside, true); };
  }, [open]);

  return (
    <span className="relative inline-flex align-middle" ref={root}>
      <button type="button" aria-label={`About ${subject}`} aria-expanded={open} onClick={() => setOpen(!open)}
        className={`rounded p-0.5 hover:bg-slate-100 hover:text-slate-700 ${open ? 'text-slate-700' : 'text-slate-400'}`}>
        <Info className="h-3 w-3" />
      </button>
      {open && (
        <span role="note" className="absolute left-0 top-full z-10 mt-1 w-64 rounded-md border border-slate-200 bg-white p-2 text-[11px] leading-4 text-slate-700 shadow-lg">
          {text}
        </span>
      )}
    </span>
  );
};
