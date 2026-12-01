import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DesignGraphDialog } from '../DesignGraphDialog';
import { designExplorationService } from '../../services/DesignExplorationService';
import type { BuildingModel } from '../../types/building';

const building = (id: string, name: string) => ({ id, name, points: [], floors: 3, floorHeight: 3 }) as unknown as BuildingModel;

describe('DesignGraphDialog energy cards', () => {
  it("names the building a node's energy study simulated", () => {
    designExplorationService.updateNodeSnapshot('baseline', {
      name: 'Run 1',
      buildings: [building('a', 'Building A'), building('b', 'Building B')],
      metrics: { heatingDemand: 40, coolingDemand: 5, totalEnergy: 45 },
      energyRun: { status: 'complete', buildingId: 'b' },
    });
    render(<DesignGraphDialog isOpen onClose={() => undefined} onReinstateConfiguration={() => undefined} />);

    fireEvent.click(screen.getAllByText('Run 1')[0]);

    expect(screen.getByText('Energy for:').nextElementSibling).toHaveTextContent('Building B');
    expect(screen.getByText('Building:').nextElementSibling).toHaveTextContent('Building B');
  });

  it('says an option opened from a snapshot ran before it, and needs a rerun', () => {
    designExplorationService.setGraph({ nodes: [{ id: 'opened', name: 'Opened', timestamp: new Date(), buildings: [building('a', 'Building A')],
      metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: 0 },
      previousRun: { ranAt: '2026-12-08T13:10:00Z', daylight: { status: 'complete', quality: 'final' }, energy: { status: 'complete', buildingId: 'a' } } }],
      edges: [], currentNodeId: 'opened' });
    render(<DesignGraphDialog isOpen onClose={() => undefined} onReinstateConfiguration={() => undefined} />);
    fireEvent.click(screen.getAllByText('Opened')[0]);
    expect(screen.getByRole('note')).toHaveTextContent('This option ran daylight and energy on 8 Dec');
    expect(screen.getByRole('note')).toHaveTextContent('(final daylight)');
  });

  it('shows drafts as cards: a kept draft can be opened, the one you are on says so', () => {
    designExplorationService.setGraph({ nodes: [
      { id: 'one', name: 'One', timestamp: new Date(), buildings: [building('a', 'Building A')], metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: 0 } },
      { id: 'two', name: 'Two', parentId: 'one', timestamp: new Date(), buildings: [building('a', 'Building A')], metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: 0 } },
    ], edges: [{ from: 'one', to: 'two' }], currentNodeId: 'two', drafts: [{ optionId: 'one', buildings: [building('a', 'Building A')], updatedAt: new Date() }] });
    const onOpenDraft = vi.fn();
    render(<DesignGraphDialog isOpen onClose={() => undefined} onReinstateConfiguration={() => undefined} onOpenDraft={onOpenDraft} liveDraftOf="two" />);
    const drafts = screen.getAllByText('Draft');
    expect(drafts).toHaveLength(2);
    fireEvent.click(drafts[0]);
    expect(screen.getByText('Draft of “One”')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Open Draft/ }));
    expect(onOpenDraft).toHaveBeenCalledWith('one');
    fireEvent.click(screen.getAllByText('Draft')[1]);
    expect(screen.getByText('Draft of “Two”')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Open Draft/ })).toBeNull();
    expect(screen.getByText(/This is what you see now/)).toBeInTheDocument();
  });

  it('discards a draft after asking, from the button or the Delete key, without the key reaching the workspace', () => {
    designExplorationService.setGraph({ nodes: [
      { id: 'one', name: 'One', timestamp: new Date(), buildings: [building('a', 'Building A')], metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: 0 } },
    ], edges: [], currentNodeId: 'one', drafts: [{ optionId: 'one', buildings: [building('a', 'Building A')], updatedAt: new Date() }] });
    const onDiscardDraft = vi.fn();
    const workspaceDelete = vi.fn();
    window.addEventListener('keydown', workspaceDelete);
    render(<DesignGraphDialog isOpen onClose={() => undefined} onReinstateConfiguration={() => undefined} onDiscardDraft={onDiscardDraft} />);
    fireEvent.click(screen.getByText('Draft'));

    fireEvent.click(screen.getByRole('button', { name: /Discard Draft/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(onDiscardDraft).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: 'Delete' });
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Undo (Ctrl+Z) brings it back, as long as you stay on the current option.');
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onDiscardDraft).toHaveBeenCalledWith('one');
    expect(workspaceDelete).not.toHaveBeenCalled();
    window.removeEventListener('keydown', workspaceDelete);
  });

  it("warns that discarding the draft you're on can't be undone", () => {
    designExplorationService.setGraph({ nodes: [
      { id: 'one', name: 'One', timestamp: new Date(), buildings: [building('a', 'Building A')], metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: 0 } },
    ], edges: [], currentNodeId: 'one' });
    render(<DesignGraphDialog isOpen onClose={() => undefined} onReinstateConfiguration={() => undefined} onDiscardDraft={vi.fn()} liveDraftOf="one" />);
    fireEvent.click(screen.getByText('Draft'));
    fireEvent.click(screen.getByRole('button', { name: /Discard Draft/ }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent("You go back to the option, and the changes can't be brought back.");
  });
});
