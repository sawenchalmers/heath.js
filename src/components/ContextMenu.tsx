// The Context menu: settings for the context buildings around the design (#180).
import React from 'react';
import { Building2, CheckSquare, Square } from 'lucide-react';
import { ToolbarMenu } from './ToolbarMenu';

interface ContextMenuProps {
  disabled?: boolean;
  /** Whether the context buildings are hidden in the 3D view. */
  contextHidden: boolean;
  onToggleContext: () => void;
}

/** A toolbar button opening the Context menu, which stays open while the context buildings are shown or hidden. */
export const ContextMenu: React.FC<ContextMenuProps> = ({ disabled, contextHidden, onToggleContext }) => {
  const Box = contextHidden ? Square : CheckSquare;
  return (
    <ToolbarMenu label="Context" icon={Building2} disabled={disabled}>
      {() => <>
        <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Context</div>
        <button type="button" role="menuitemcheckbox" aria-checked={!contextHidden} onClick={onToggleContext}
          className="flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none">
          <Box className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-medium text-slate-800">Show context buildings</span>
            <span className="block text-[11px] text-slate-500">In the 3D view. Choose their shade when you run studies.</span>
          </span>
        </button>
      </>}
    </ToolbarMenu>
  );
};
