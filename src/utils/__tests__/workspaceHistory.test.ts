import { describe, expect, it, vi } from 'vitest';
import { WorkspaceHistory } from '../workspaceHistory';
import { cloneBuildingModel } from '../buildingModel';
import type { BuildingModel } from '../../types/building';
const model = (x=0) => cloneBuildingModel({id:'a',points:[{x,y:0,z:0},{x:x+10,y:0,z:0},{x,y:0,z:10}],floors:3,floorHeight:3,createdAt:new Date(0)} as BuildingModel);
describe('workspace history', () => {
  it('isolates pure snapshots, supports creation/deletion and clears redo after a new edit', () => {
    const history=new WorkspaceHistory(), building=model();
    history.record('Create',[],[building],'a'); building.points[0].x=999;
    expect(history.undo()?.models).toEqual([]);
    expect(history.redo()?.models[0].points[0].x).toBe(0);
    history.record('Delete',[model()],[],'a');
    expect(history.undo()?.models).toHaveLength(1);
    history.record('Move',[model()],[model(2)],'a');
    expect(history.canRedo).toBe(false);
    expect(history.record('No-op',[model(2)],[model(2)],'a')).toBe(false);
  });
  it('retains 100 commands and resets both stacks at workspace boundaries', () => {
    const history=new WorkspaceHistory();
    for(let i=0;i<120;i++) history.record('Move',[model(i)],[model(i+1)],'a');
    expect(history.size).toBe(100);
    for(let i=0;i<100;i++) expect(history.undo()).not.toBeNull();
    expect(history.undo()).toBeNull();
    history.clear(); expect(history.canRedo).toBe(false); expect(history.canUndo).toBe(false);
  });
});

describe('WorkspaceHistory side effects', () => {
  it('keeps a step with side effects even when the buildings are the same, and hands them back on undo and redo', () => {
    const history = new WorkspaceHistory();
    const sideEffects = { undo: vi.fn(), apply: vi.fn() };
    expect(history.record('Open snapshot', [], [], null, sideEffects)).toBe(true);
    expect(history.record('Nothing', [], [], null)).toBe(false);
    history.undo()?.sideEffect?.();
    expect(sideEffects.undo).toHaveBeenCalledOnce();
    history.redo()?.sideEffect?.();
    expect(sideEffects.apply).toHaveBeenCalledOnce();
  });

  it('adds side effects to the last step after it was recorded: undone first, redone last', () => {
    const history = new WorkspaceHistory();
    expect(history.attachToLast({ undo: () => undefined, apply: () => undefined })).toBe(false);
    const order: string[] = [];
    history.record('Change', [], [], null, { undo: () => order.push('step undo'), apply: () => order.push('step redo') });
    expect(history.attachToLast({ undo: () => order.push('added undo'), apply: () => order.push('added redo') })).toBe(true);
    history.undo()?.sideEffect?.();
    history.redo()?.sideEffect?.();
    expect(order).toEqual(['added undo', 'step undo', 'step redo', 'added redo']);
  });
});
