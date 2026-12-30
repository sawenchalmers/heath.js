import type { BuildingModel } from '../types/building';
import { cloneBuildingModels } from './buildingModel';

/** What else a step changes besides the buildings (e.g. the design history): `apply` makes the change, first and on redo; `undo` reverses it. */
export interface WorkspaceSideEffects { apply: () => void; undo: () => void }

export interface WorkspaceCommand {
  label: string;
  before: BuildingModel[];
  after: BuildingModel[];
  selection: string | null;
  sideEffects?: WorkspaceSideEffects;
}

/** Pure model snapshots only: no scene resources or references to mutable drafts. */
export class WorkspaceHistory {
  private past: WorkspaceCommand[] = [];
  private future: WorkspaceCommand[] = [];
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  get size() { return this.past.length; }
  record(label: string, before: BuildingModel[], after: BuildingModel[], selection: string | null, sideEffects?: WorkspaceSideEffects) {
    // A step with side effects is kept even when the buildings didn't change (e.g. a snapshot with the same buildings).
    if (!sideEffects && JSON.stringify(before) === JSON.stringify(after)) return false;
    this.past.push({ label, before: cloneBuildingModels(before), after: cloneBuildingModels(after), selection, ...(sideEffects ? { sideEffects } : {}) });
    if (this.past.length > 100) this.past.shift();
    this.future = [];
    return true;
  }
  /**
   * Add what else the last step changed, found out after it was recorded (e.g. confirming that a change replaces a
   * draft, #125). Undo reverses these before the step's own side effects, redo applies them after. False if there's
   * no step to add them to.
   */
  attachToLast(sideEffects: WorkspaceSideEffects) {
    const last = this.past[this.past.length - 1];
    if (!last) return false;
    const earlier = last.sideEffects;
    last.sideEffects = {
      undo: () => { sideEffects.undo(); earlier?.undo(); },
      apply: () => { earlier?.apply(); sideEffects.apply(); },
    };
    return true;
  }
  undo() {
    const command = this.past.pop();
    if (!command) return null;
    this.future.push(command);
    return { models: cloneBuildingModels(command.before), selection: command.selection, sideEffect: command.sideEffects?.undo };
  }
  redo() {
    const command = this.future.pop();
    if (!command) return null;
    this.past.push(command);
    return { models: cloneBuildingModels(command.after), selection: command.selection, sideEffect: command.sideEffects?.apply };
  }
  clear() { this.past = []; this.future = []; }
}
