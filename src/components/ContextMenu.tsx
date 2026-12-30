// The Context menu: settings for the context buildings around the design (#180).
import React from 'react';
import { Building2 } from 'lucide-react';
import { ToolbarMenu } from './ToolbarMenu';

interface ContextMenuProps {
  disabled?: boolean;
  /** Whether the context buildings are hidden in the 3D view. */
  contextHidden: boolean;
  onToggleContext: () => void;
}

/** A toolbar button opening the Context menu, which stays open while the context buildings are shown or hidden. */
export const ContextMenu: React.FC<ContextMenuProps> = ({ disabled, contextHidden, onToggleContext }) => (
  <ToolbarMenu label="Context" icon={Building2} disabled={disabled}>
    {() => <>
      <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Context</div>
      <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-slate-100">
        <input type="checkbox" role="menuitemcheckbox" checked={!contextHidden} onChange={onToggleContext} className="shrink-0" />
        <span className="text-[12px] font-medium text-slate-800">Show context buildings in 3D view</span>
      </label>
    </>}
  </ToolbarMenu>
);
