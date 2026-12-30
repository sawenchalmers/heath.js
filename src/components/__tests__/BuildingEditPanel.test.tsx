import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { BuildingData } from '../../types/building';
import { createBuildingEditDraft, type BuildingEditDraft } from '../../hooks/useBuildingEditSession';
import type { WorkspaceEditor } from '../../hooks/useWorkspaceEditor';
import { NO_CUSTOM_CONSTRUCTIONS, withConstruction, withoutConstruction } from '../../services/CustomConstructions';
import { BuildingEditPanel } from '../BuildingEditPanel';

vi.mock('../../services/EPSMService', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/EPSMService')>(),
  getEPSMConstructionOptions: vi.fn(() => Promise.resolve({
    wall: [{ label: 'Brick wall', value: 'Brick wall', gwp: 95.5, uValue: 0.35 }, { label: 'Name only', value: 'Name only', gwp: 0, uValue: 0 }],
    floor: [], roof: [], window: [],
    byName: new Map([
      ['Brick wall', { u_value_w_m2k: 0.35, gwp_kgco2e_per_m2: 95.5, layers: [{ material_name: 'Brick', thickness_m: 0.1, layer_order: 1 }, { material_name: 'Insulation', thickness_m: 0.09, layer_order: 2 }] }],
      ['Name only', { u_value_w_m2k: 0, gwp_kgco2e_per_m2: 0, layers: [] }],
    ]),
  })),
}));

const makeBuilding = (id = 'building-a', floors = 3): BuildingData => ({
  id,
  mesh: { userData: {}, material: {} } as BuildingData['mesh'],
  points: [{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 10, y: 0, z: 8 }, { x: 0, y: 0, z: 8 }],
  footprintArea: 80,
  metrics: { footprintArea: 80, grossFloorArea: 80 * floors, perimeter: 36, totalHeight: floors * 3 },
  floors,
  floorHeight: 3,
  color: 0x3b82f6,
  createdAt: new Date(),
  window_to_wall_ratio: 0.4,
  window_overhang: false,
  window_overhang_depth: 0.5
});

const ControlledPanel = ({
  initialDraft,
  initialConstructions = NO_CUSTOM_CONSTRUCTIONS,
  onCommit,
  onCancel,
}: {
  initialDraft: BuildingEditDraft;
  initialConstructions?: typeof NO_CUSTOM_CONSTRUCTIONS;
  onCommit: (draft: BuildingEditDraft) => void;
  onCancel: () => void;
}) => {
  const [draft, setDraft] = useState(initialDraft);
  const [baseDraft] = useState(initialDraft);
  const [constructions, setConstructions] = useState(initialConstructions);
  return (
    <BuildingEditPanel
      draft={draft}
      baseDraft={baseDraft}
      onChange={setDraft}
      customConstructions={constructions}
      onAddCustomConstruction={(element, construction) => {
        setConstructions(withConstruction(constructions, element, construction));
        setDraft({ ...draft, [`${element}_construction`]: construction });
      }}
      onDeleteCustomConstruction={(element, construction) => {
        setConstructions(withoutConstruction(constructions, element, construction));
        setDraft({ ...draft, [`${element}_construction`]: 'Brick wall' });
      }}
      countBuildingsUsing={() => 2}
      onReset={() => setDraft(baseDraft)}
      onCommit={() => onCommit(draft)}
      onCancel={onCancel}
    />
  );
};

const setup = (building = makeBuilding()) => {
  const onCommit = vi.fn();
  const onCancel = vi.fn();
  const view = render(
    <ControlledPanel
      initialDraft={createBuildingEditDraft(building)}
      onCommit={onCommit}
      onCancel={onCancel}
    />
  );
  // Every section starts closed; the tests open the ones they use.
  for (const section of [/identity/i, /form & massing/i, /façade/i]) fireEvent.click(screen.getByRole('button', { name: section }));
  return { ...view, onCommit, onCancel };
};

describe('BuildingEditPanel controlled draft', () => {
  it('starts with every section closed', () => {
    render(<ControlledPanel initialDraft={createBuildingEditDraft(makeBuilding())} onCommit={vi.fn()} onCancel={vi.fn()} />);
    const sections = ['Identity', 'Form & Massing', 'Façade', 'Constructions', 'Program', 'Systems'];
    for (const name of sections) expect(screen.getByRole('button', { name: new RegExp(name, 'i') })).toHaveAttribute('aria-expanded', 'false');
  });

  it('renders updates from the parent-owned draft', () => {
    setup();
    fireEvent.change(screen.getAllByRole('slider')[0], { target: { value: '8' } });
    expect((screen.getAllByRole('slider')[0] as HTMLInputElement).value).toBe('8');
    expect(screen.getByText('24.0 m')).toBeInTheDocument();
  });

  it('commits the latest controlled slider value', () => {
    const { onCommit } = setup();
    fireEvent.change(screen.getAllByRole('slider')[2], { target: { value: '0.83' } });
    fireEvent.pointerUp(screen.getAllByRole('slider')[2]);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0][0].window_to_wall_ratio).toBe(0.83);
  });

  it('shows the overhang depth only while the additional overhang is on', () => {
    setup();
    const depth = () => screen.queryByRole('slider', { name: 'Additional overhang depth', hidden: true });
    expect(depth()).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Additional window overhang', hidden: true }));
    expect(depth()).not.toBeNull();
  });

  it('keeps the canvas unobstructed and closes only through its close control', () => {
    const { onCancel } = setup();
    expect(screen.queryByTestId('building-edit-backdrop')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(done|cancel|reset)$/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close inspector' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('accepts text fields on blur', () => {
    const { onCommit } = setup();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Courtyard' } });
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.blur(screen.getByLabelText('Name'));
    expect(onCommit.mock.calls[0][0].name).toBe('Courtyard');
  });

  it("shows the chosen construction's properties (#201)", async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Constructions' }));
    const wall = await screen.findByRole('combobox', { name: 'Wall' });
    await waitFor(() => expect(wall).toHaveAccessibleDescription(/Uses Brick wall.*U 0\.35 W\/m²K · 190 mm · GWP 95\.5 kg CO₂e\/m²/));
    expect(screen.getByText('190 mm')).toHaveAttribute('title', 'Layers, from outside:\nBrick, 100 mm\nInsulation, 90 mm');
  });

  it('offers a construction without layers only while the building uses it', async () => {
    setup({ ...makeBuilding(), wall_construction: 'Name only' });
    fireEvent.click(screen.getByRole('button', { name: 'Constructions' }));
    const wall = await screen.findByRole('combobox', { name: 'Wall' });
    await waitFor(() => expect(wall).toHaveAccessibleDescription(/U no data · GWP no data.*generic uninsulated layer/));
    expect(wall).toHaveValue('Name only');
    fireEvent.change(wall, { target: { value: 'Brick wall' } });
    expect(screen.queryByRole('option', { name: 'Name only' })).not.toBeInTheDocument();
  });

  it("makes a custom construction with the + button, and offers it in the menu (#110)", async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Constructions' }));
    const wall = await screen.findByRole('combobox', { name: 'Wall' });
    fireEvent.click(screen.getByRole('button', { name: 'New wall construction' }));
    expect(screen.getByLabelText('Name', { selector: '[role=group] input' })).toHaveValue('Wall 1');
    const uValue = screen.getByLabelText('U-value [W/m²K]');
    fireEvent.focus(uValue);
    for (const [typed, isWrong] of [['0', false], ['0,0', false], ['0,01', true], ['50', true]] as const) {
      fireEvent.change(uValue, { target: { value: typed } });
      expect(uValue).toHaveAttribute('aria-invalid', String(isWrong));
      expect(uValue).toHaveAccessibleDescription('0.05 to 4');
    }
    fireEvent.change(uValue, { target: { value: ' 0,12 ' } });
    expect(uValue).toHaveValue('0,12');
    fireEvent.change(uValue, { target: { value: 'asfj' } });
    expect(uValue).toHaveValue('0,12');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    uValue.focus();
    fireEvent.keyDown(uValue, { key: 'Enter' });
    const thickness = screen.getByLabelText('Thickness [mm]');
    expect(thickness).toHaveFocus();
    fireEvent.change(thickness, { target: { value: '450' } });
    fireEvent.keyDown(thickness, { key: 'Enter' });
    expect(wall).toHaveFocus();
    expect(screen.queryByRole('group', { name: 'New wall construction' })).not.toBeInTheDocument();
    expect(wall).toHaveDisplayValue('Wall 1');
    await waitFor(() => expect(wall).toHaveAccessibleDescription(/U 0\.12 W\/m²K · 450 mm · GWP no data/));
    expect(screen.getByRole('button', { name: 'Edit “Wall 1”' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'New wall construction' }));
    expect(screen.getByLabelText('Name', { selector: '[role=group] input' })).toHaveValue('Wall 2');
    expect(screen.queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument();
    // An open form can't be replaced or closed by the menus and the other buttons, so nothing typed is lost.
    for (const name of ['New roof construction', 'New wall construction', 'Edit “Wall 1”']) expect(screen.getByRole('button', { name })).toBeDisabled();
    expect(wall).toBeDisabled();
    // A click on a greyed-out control moves the focus to the section, where Backspace must not reach the editor.
    const section = wall.closest<HTMLElement>('[tabindex="-1"]')!;
    const deletesBuilding = vi.fn();
    window.addEventListener('keydown', deletesBuilding);
    fireEvent.keyDown(section, { key: 'Backspace' });
    fireEvent.keyDown(section, { key: 'Escape' });
    window.removeEventListener('keydown', deletesBuilding);
    expect(deletesBuilding).not.toHaveBeenCalled();
    expect(wall).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Edit “Wall 1”' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByText(/2 buildings use it/)).toBeInTheDocument();
    const reachesEditor = vi.fn();
    window.addEventListener('keydown', reachesEditor);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Cancel' }), { key: 'Delete' });
    window.removeEventListener('keydown', reachesEditor);
    expect(reachesEditor).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Cancel' }), { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(wall).toHaveFocus();
    expect(wall).toHaveDisplayValue('Brick wall');
    expect(screen.queryByRole('option', { name: 'Wall 1' })).not.toBeInTheDocument();
  });

  it.each([
    { version: 'older version', listed: [{ name: 'Straw', uValue: 0.2, thicknessMm: 450, thermalMass: 'light' as const }], suggestedName: 'Straw 2' },
    { version: 'deleted', listed: [], suggestedName: 'Straw' },
  ])('offers a construction the project has no more ($version) while the building uses it, and copies it to a new one', async ({ version, listed, suggestedName }) => {
    const straw = { name: 'Straw', uValue: 0.12, thicknessMm: 450, thermalMass: 'light' as const };
    render(<ControlledPanel initialDraft={createBuildingEditDraft({ ...makeBuilding(), wall_construction: straw })}
      initialConstructions={{ ...NO_CUSTOM_CONSTRUCTIONS, wall: listed }} onCommit={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Constructions' }));
    const wall = await screen.findByRole('combobox', { name: 'Wall' });
    expect(wall).toHaveDisplayValue(`Straw (${version})`);
    await waitFor(() => expect(wall).toHaveAccessibleDescription(/U 0\.12/));
    fireEvent.click(screen.getByRole('button', { name: 'New construction from “Straw”' }));
    expect(screen.getByLabelText('Name', { selector: '[role=group] input' })).toHaveValue(suggestedName);
    expect(screen.getByLabelText('U-value [W/m²K]')).toHaveValue('0.12');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(wall).toHaveDisplayValue(suggestedName);
    expect(screen.queryByRole('option', { name: `Straw (${version})` })).not.toBeInTheDocument();
  });

  it('renders a reinstated same-id draft without retaining the previous floor value', () => {
    const callbacks = { onChange: vi.fn(), onReset: vi.fn(), onCommit: vi.fn(), onCancel: vi.fn() };
    const tenFloors = createBuildingEditDraft(makeBuilding('building-a', 10));
    const sixFloors = createBuildingEditDraft(makeBuilding('building-a', 6));
    const { rerender } = render(
      <BuildingEditPanel draft={tenFloors} baseDraft={tenFloors} {...callbacks} />
    );
    fireEvent.click(screen.getByRole('button', { name: /form & massing/i }));
    expect((screen.getAllByRole('slider')[0] as HTMLInputElement).value).toBe('10');

    rerender(<BuildingEditPanel draft={sixFloors} baseDraft={sixFloors} {...callbacks} />);
    expect((screen.getAllByRole('slider')[0] as HTMLInputElement).value).toBe('6');
  });
});


describe('building summary actions', () => {
  it('keeps results discoverable and routes building deletion independently of vertex selection', () => {
    const draft = createBuildingEditDraft(makeBuilding());
    const onViewResults = vi.fn(), deleteSelectedBuilding = vi.fn();
    const editor = { state: { tool: 'select', vertex: null }, deleteSelectedBuilding } as unknown as WorkspaceEditor;
    const props = { draft, baseDraft: draft, editor, onChange: vi.fn(), onReset: vi.fn(), onCommit: vi.fn(), onCancel: vi.fn(), onViewResults };
    const { rerender } = render(<BuildingEditPanel {...props} hasResults={false} />);
    expect(screen.getByRole('button', { name: 'View results' })).toBeDisabled();
    expect(screen.getByText('80.0 m²')).toBeInTheDocument();
    expect(screen.getByText('No current results. Run studies to view analysis.')).toBeInTheDocument();
    // The exact coordinate fields are gone (#36).
    expect(screen.queryByText(/centroid/i)).toBeNull();
    rerender(<BuildingEditPanel {...props} hasResults />);
    fireEvent.click(screen.getByRole('button', { name: 'View results' }));
    expect(onViewResults).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Delete building' }));
    expect(deleteSelectedBuilding).toHaveBeenCalledOnce();
  });

  it('says when the option ran before its snapshot, and that it needs a rerun', () => {
    const draft = createBuildingEditDraft(makeBuilding());
    const editor = { state: { tool: 'select', vertex: null } } as unknown as WorkspaceEditor;
    render(<BuildingEditPanel draft={draft} baseDraft={draft} editor={editor} onChange={vi.fn()} onReset={vi.fn()} onCommit={vi.fn()} onCancel={vi.fn()} ranBeforeSnapshotAt="8 Dec, 14:10" />);
    expect(screen.getByRole('status')).toHaveTextContent("This option ran on 8 Dec, 14:10, before it was saved. Saved work doesn't keep results");
  });

  it('names the studies that ran before the snapshot, e.g. the daylight study left after an energy rerun', () => {
    const draft = createBuildingEditDraft(makeBuilding());
    const editor = { state: { tool: 'select', vertex: null } } as unknown as WorkspaceEditor;
    render(<BuildingEditPanel draft={draft} baseDraft={draft} editor={editor} onChange={vi.fn()} onReset={vi.fn()} onCommit={vi.fn()} onCancel={vi.fn()} ranBeforeSnapshotAt="8 Dec, 14:10" ranBeforeSnapshotStudies="daylight study" />);
    expect(screen.getByRole('status')).toHaveTextContent("This option's daylight study ran on 8 Dec, 14:10, before it was saved.");
  });

  it("on a draft, says it has no results yet and how to get the option's results back", () => {
    const draft = createBuildingEditDraft(makeBuilding());
    const editor = { state: { tool: 'select', vertex: null } } as unknown as WorkspaceEditor;
    render(<BuildingEditPanel draft={draft} baseDraft={draft} editor={editor} onChange={vi.fn()} onReset={vi.fn()} onCommit={vi.fn()} onCancel={vi.fn()} draftOf="5 floors" resultsChangedSince="5 floors" />);
    expect(screen.getByRole('status')).toHaveTextContent('This draft has no results yet. Run studies to make it a new option, or reinstate “5 floors” to see its results. Your changes are kept as a draft.');
  });

  it('says why the results are hidden when an edit made them out of date', () => {
    const draft = createBuildingEditDraft(makeBuilding());
    const editor = { state: { tool: 'select', vertex: null } } as unknown as WorkspaceEditor;
    render(<BuildingEditPanel draft={draft} baseDraft={draft} editor={editor} onChange={vi.fn()} onReset={vi.fn()} onCommit={vi.fn()} onCancel={vi.fn()} resultsChangedSince="Run 3" />);
    expect(screen.getByRole('status')).toHaveTextContent('The design has changed since the run “Run 3”, so its results are hidden.');
    expect(screen.queryByText('No current results. Run studies to view analysis.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View results' })).toBeDisabled();
  });
});
