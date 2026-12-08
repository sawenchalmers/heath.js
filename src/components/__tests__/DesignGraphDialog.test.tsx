import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DesignGraphDialog } from '../DesignGraphDialog';
import { designExplorationService } from '../../services/DesignExplorationService';
import type { BuildingModel } from '../../types/building';

const building = (id: string, name: string) => ({ id, name, points: [], floors: 3, floorHeight: 3 }) as unknown as BuildingModel;

describe('DesignGraphDialog closing', () => {
  it('closes on a press outside the dialog, not on one inside it', () => {
    const onClose = vi.fn();
    const { container } = render(<DesignGraphDialog isOpen onClose={onClose} onReinstateConfiguration={() => undefined} />);
    fireEvent.pointerDown(screen.getByText('Design history'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(container.firstElementChild!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape, which then does not reach the workspace', () => {
    const onClose = vi.fn(), workspace = vi.fn();
    window.addEventListener('keydown', workspace);
    render(<DesignGraphDialog isOpen onClose={onClose} onReinstateConfiguration={() => undefined} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(workspace).not.toHaveBeenCalled();
    window.removeEventListener('keydown', workspace);
  });

  it('keeps Delete and Backspace from reaching the workspace, so they cannot change the scene behind it', () => {
    const workspace = vi.fn();
    window.addEventListener('keydown', workspace);
    render(<DesignGraphDialog isOpen onClose={() => undefined} onReinstateConfiguration={() => undefined} />);
    fireEvent.keyDown(window, { key: 'Delete' });
    fireEvent.keyDown(window, { key: 'Backspace' });
    expect(workspace).not.toHaveBeenCalled();
    window.removeEventListener('keydown', workspace);
  });
});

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

  it('shows on the card, under its name, the building its studies simulated', () => {
    designExplorationService.updateNodeSnapshot('baseline', {
      name: 'Run 1',
      buildings: [building('a', 'Building A'), building('b', 'Building B')],
      energyRun: { status: 'complete', buildingId: 'b' },
    });
    const { container } = render(<DesignGraphDialog isOpen onClose={() => undefined} onReinstateConfiguration={() => undefined} />);
    const cardTexts = [...container.querySelectorAll('svg.bg-slate-50 text')].map(text => text.textContent);
    expect(cardTexts.slice(0, 2)).toEqual(['Run 1', 'Building B']);
  });

  it('draws the metric rows as SVG, not as HTML in a foreignObject, which Safari drops when zoomed', () => {
    designExplorationService.updateNodeSnapshot('baseline', { name: 'Run 1', buildings: [building('a', 'Building A')] });
    const { container } = render(<DesignGraphDialog isOpen onClose={() => undefined} onReinstateConfiguration={() => undefined} />);
    const svg = container.querySelector('svg.bg-slate-50')!;
    expect(svg.querySelector('foreignObject')).toBeNull();
    expect([...svg.querySelectorAll('text')].map(text => text.textContent)).toEqual(expect.arrayContaining(['sDA', 'Energy', 'GWP']));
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

  it('shows on the card that energy is running, as daylight does, and sDA to one decimal', () => {
    designExplorationService.setGraph({ nodes: [{ id: 'energy', name: 'Energy', timestamp: new Date(), buildings: [building('a', 'Building A')],
      metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: 100 / 3 }, daylightRun: { status: 'complete' }, energyRun: { status: 'running' } }],
      edges: [], currentNodeId: 'energy' });
    const { container } = render(<DesignGraphDialog isOpen onClose={() => undefined} onReinstateConfiguration={() => undefined} />);
    const card = container.querySelector('svg.bg-slate-50')!.textContent!.replace(/\s+/g, '');
    expect(card).toContain('sDA33.3%');
    expect(card).toContain('Energyrunning');
  });

  it('says daylight autonomy is running while the daylight study is on its way (#101)', () => {
    designExplorationService.setGraph({ nodes: [{ id: 'running', name: 'Running', timestamp: new Date(), buildings: [building('a', 'Building A')],
      metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: 0 }, daylightRun: { status: 'running' } }],
      edges: [], currentNodeId: 'running' });
    render(<DesignGraphDialog isOpen onClose={() => undefined} onReinstateConfiguration={() => undefined} />);
    fireEvent.click(screen.getAllByText('Running')[0]);
    expect(screen.getByText('Daylight Autonomy:').nextElementSibling).toHaveTextContent('running');
  });

  it('shows a finished 0% daylight autonomy as 0%, and a failed run as failed (#101)', () => {
    const node = (id: string, status: 'complete' | 'failed') => ({ id, name: id, timestamp: new Date(), buildings: [building('a', 'Building A')],
      metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: 0 }, daylightRun: { status } });
    designExplorationService.setGraph({ nodes: [node('Dark', 'complete'), node('Broken', 'failed')], edges: [], currentNodeId: 'Dark' });
    render(<DesignGraphDialog isOpen onClose={() => undefined} onReinstateConfiguration={() => undefined} />);
    fireEvent.click(screen.getAllByText('Dark')[0]);
    expect(screen.getByText('Daylight Autonomy:').nextElementSibling).toHaveTextContent('0.0%');
    fireEvent.click(screen.getAllByText('Broken')[0]);
    expect(screen.getByText('Daylight Autonomy:').nextElementSibling).toHaveTextContent('failed');
  });

  it('selects the option you are on each time it opens, after your own selection (#101)', () => {
    const node = (id: string, sda: number, status: 'complete' | 'running') => ({ id, name: id, timestamp: new Date(), buildings: [building('a', 'Building A')],
      metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: sda }, daylightRun: { status } });
    designExplorationService.setGraph({ nodes: [node('First', 40, 'complete'), node('Second', 20, 'complete')], edges: [], currentNodeId: 'Second' });
    const dialog = (isOpen: boolean) => <DesignGraphDialog isOpen={isOpen} onClose={() => undefined} onReinstateConfiguration={() => undefined} />;
    const { rerender } = render(dialog(true));
    const sda = () => screen.getByText('Daylight Autonomy:').nextElementSibling;
    expect(sda()).toHaveTextContent('20.0%');
    fireEvent.click(screen.getAllByText('First')[0]);
    expect(sda()).toHaveTextContent('40.0%');
    rerender(dialog(false));
    act(() => designExplorationService.setGraph({ nodes: [node('First', 40, 'complete'), node('Second', 20, 'complete'), node('Third', 0, 'running')],
      edges: [], currentNodeId: 'Third' }));
    rerender(dialog(true));
    expect(sda()).toHaveTextContent('running');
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

  it('discards a draft from the button or the Delete key, without the key reaching the workspace', () => {
    const graph = { nodes: [
      { id: 'one', name: 'One', timestamp: new Date(), buildings: [building('a', 'Building A')], metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: 0 } },
    ], edges: [], currentNodeId: 'one', drafts: [{ optionId: 'one', buildings: [building('a', 'Building A')], updatedAt: new Date() }] };
    designExplorationService.setGraph(graph);
    const onDiscardDraft = vi.fn();
    const workspaceDelete = vi.fn();
    window.addEventListener('keydown', workspaceDelete);
    render(<DesignGraphDialog isOpen onClose={() => undefined} onReinstateConfiguration={() => undefined} onDiscardDraft={onDiscardDraft} />);

    fireEvent.click(screen.getByText('Draft'));
    fireEvent.click(screen.getByRole('button', { name: /Discard Draft/ }));
    expect(onDiscardDraft).toHaveBeenCalledWith('one');

    fireEvent.click(screen.getByText('Draft'));
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(onDiscardDraft).toHaveBeenCalledTimes(2);
    expect(workspaceDelete).not.toHaveBeenCalled();
    window.removeEventListener('keydown', workspaceDelete);
  });


  it('shows the latest draft notice in its footer', () => {
    render(<DesignGraphDialog isOpen onClose={() => undefined} onReinstateConfiguration={() => undefined}
      notice="Draft of “One” discarded. Ctrl+Z to undo." />);
    expect(screen.getByText('Draft of “One” discarded. Ctrl+Z to undo.')).toBeInTheDocument();
    expect(screen.queryByText(/design options? saved/)).toBeNull();
  });
});
