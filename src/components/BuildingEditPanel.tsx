import React, { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChevronDown, Eye, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { WorkspaceEditor } from '../hooks/useWorkspaceEditor';
import type { BuildingEditDraft } from '../hooks/useBuildingEditSession';
import { BUILDING_PROGRAMS, DEFAULT_BUILDING_COLOR, HVAC_SYSTEMS, STRUCTURAL_SYSTEMS, type ConstructionElement, type CustomConstruction } from '../types/building';
import { EXPLANATIONS } from '../config/explanations';
import { DEFAULT_FACADE_PARAMETERS, getBuildingFacadeParameters } from '../services/FacadeGeometry';
import { constructionProperties, getEPSMConstructionOptions, type ConstructionOption, type ConstructionProperties, type EPSMConstructionOptions } from '../services/EPSMService';
import { CONSTRUCTION_ELEMENTS, isSameConstruction, NO_CUSTOM_CONSTRUCTIONS, type CustomConstructionLists } from '../services/CustomConstructions';
import { CustomConstructionForm } from './CustomConstructionForm';
import { calculateBuildingMetrics, validateFootprint } from '../utils/buildingMetrics';

export type { BuildingEditDraft } from '../hooks/useBuildingEditSession';

const MUTED_COLORS = [
  { name: 'Light gray', value: DEFAULT_BUILDING_COLOR },
  { name: 'Slate', value: 0x7C8FA3 },
  { name: 'Teal', value: 0x6E9C9A },
  { name: 'Sage', value: 0x879E7B },
  { name: 'Ochre', value: 0xB89A62 },
  { name: 'Terracotta', value: 0xB97867 },
  { name: 'Rose', value: 0xB87B84 },
  { name: 'Plum', value: 0x8D809B },
  { name: 'Graphite', value: 0x747B85 },
];

interface BuildingEditPanelProps {
  draft: BuildingEditDraft;
  baseDraft: BuildingEditDraft;
  editor?: WorkspaceEditor;
  hasResults?: boolean;
  /** The run whose results this building had before the design changed, if any (#83). */
  resultsChangedSince?: string;
  /** The option whose draft you're on (#125): then the panel says how to get its results back. */
  draftOf?: string;
  /** When the current option ran, if it ran before its snapshot and hasn't run since. */
  ranBeforeSnapshotAt?: string;
  /** Which of its studies ran then, e.g. "daylight study"; without it, the message says the option ran. */
  ranBeforeSnapshotStudies?: string;
  onViewResults?: () => void;
  onChange: (draft: BuildingEditDraft) => void;
  /** The project's custom constructions, which the menus offer (#110). */
  customConstructions?: CustomConstructionLists;
  /** Add a new custom construction to the project and use it for this building. */
  onAddCustomConstruction?: (element: ConstructionElement, construction: CustomConstruction) => void;
  /** Save an edited custom construction in the project and on every building that uses it. */
  onEditCustomConstruction?: (element: ConstructionElement, current: CustomConstruction, edited: CustomConstruction) => void;
  /** Delete a custom construction from the project; the buildings that use it get the default construction. */
  onDeleteCustomConstruction?: (element: ConstructionElement, construction: CustomConstruction) => void;
  /** How many buildings in the scene use a custom construction. */
  countBuildingsUsing?: (element: ConstructionElement, construction: CustomConstruction) => number;
  onReset: () => void;
  onCommit: () => void;
  onCancel: () => void;
}

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="block space-y-1.5">
    <span className="text-[11px] font-medium text-slate-600">{label}</span>
    {children}
  </label>
);

const Section = ({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: React.ReactNode }) => (
  <section className="border-b border-slate-200">
    <button type="button" onClick={onToggle} aria-expanded={open} className="flex h-10 w-full items-center justify-between text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-600">
      {title}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
    </button>
    {open && <div className="space-y-4 pb-4">{children}</div>}
  </section>
);

/** The menu's value for a custom construction of the project, kept apart from EPSM's names. */
const customValue = (construction: CustomConstruction) => `custom:${construction.name}`;
/** The menu's value for the building's construction when the project's list doesn't have that version: an older or deleted one. */
const UNLISTED_VERSION = 'unlisted version';
/** Hover text of what is greyed out while a construction form is open. */
const FORM_OPEN = 'Save or cancel the open construction first.';

/** The chosen construction's key figures below its menu, each explained on hover; the layers are on the thickness (#201). */
const ConstructionSummary = ({ id, element, properties }: { id: string; element: ConstructionElement; properties: ConstructionProperties }) => {
  const { name, isDefault, isCustom, uValue, gwp, gValue, thicknessMm, layers } = properties;
  const isWindow = gValue !== undefined;
  const figures = [
    { text: `U ${uValue !== undefined ? `${uValue.toFixed(2)} W/m²K` : 'no data'}`, explanation: EXPLANATIONS.uValue },
    ...(isWindow ? [{ text: `g ${gValue.toFixed(2)}`, explanation: isCustom ? EXPLANATIONS.gValue : `${EXPLANATIONS.gValue} The energy study uses the same value for all default window constructions.` }] : []),
    ...(thicknessMm !== undefined ? [{
      text: `${thicknessMm} mm`,
      explanation: isCustom ? (element === 'wall' ? EXPLANATIONS.wallThickness : EXPLANATIONS.otherThickness) : ['Layers, from outside:', ...layers.map(layer => `${layer.material}, ${layer.thicknessMm} mm`)].join('\n'),
    }] : []),
    { text: `GWP ${gwp !== undefined ? `${gwp.toFixed(1)} kg CO₂e/m²` : 'no data'}`, explanation: EXPLANATIONS.gwp },
  ];
  return (
    <div id={id} className="mt-1 text-[10px] leading-4 text-slate-500">
      {isDefault && <p>Uses {name}</p>}
      <p className="tabular-nums text-slate-600">
        {figures.map(({ text, explanation }, index) => <React.Fragment key={text}>{index > 0 && ' · '}<span className="cursor-help" title={explanation}>{text}</span></React.Fragment>)}
      </p>
      {!isWindow && !isCustom && layers.length === 0 && <p className="text-amber-700">Layers missing: replaced with a generic uninsulated layer in the energy study.</p>}
    </div>
  );
};

export const BuildingEditPanel: React.FC<BuildingEditPanelProps> = ({ draft, onChange, onCommit, onCancel, editor, hasResults = false, resultsChangedSince, draftOf, ranBeforeSnapshotAt, ranBeforeSnapshotStudies, onViewResults, customConstructions = NO_CUSTOM_CONSTRUCTIONS, onAddCustomConstruction, onEditCustomConstruction, onDeleteCustomConstruction, countBuildingsUsing }) => {
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState({ identity: false, massing: false, facade: false, constructions: false, program: false, systems: false });
  /**
   * The custom construction form that's open: for which element, and whether it edits the chosen one, makes a copy of
   * it or makes a new one.
   */
  const [constructionForm, setConstructionForm] = useState<{ element: ConstructionElement; mode: 'edit' | 'copy' | 'new' } | null>(null);
  /** While a form is open, the menus and buttons that would replace or close it are greyed out, so nothing typed is lost. */
  const isFormOpen = constructionForm !== null;
  const constructionMenus = useRef<Partial<Record<ConstructionElement, HTMLSelectElement | null>>>({});
  /** Close the form and move the focus to its menu, so the keyboard stays in the panel and Backspace can't delete the building. */
  const closeConstructionForm = (element: ConstructionElement) => {
    flushSync(() => setConstructionForm(null));  // the menu takes the focus only once it's no longer greyed out
    constructionMenus.current[element]?.focus();
  };
  const [epsm, setEpsm] = useState<EPSMConstructionOptions | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getEPSMConstructionOptions(controller.signal).then(setEpsm).catch(() => undefined);
    return () => controller.abort();
  }, []);

  const metrics = useMemo(() => calculateBuildingMetrics(draft.points, draft.floors, draft.floorHeight), [draft.points, draft.floors, draft.floorHeight]);
  const wallThickness = getBuildingFacadeParameters(draft).wallThickness;
  const footprintError = useMemo(() => validateFootprint(draft.points), [draft.points]);
  const inputClass = 'h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-[12px] text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';

  const iconButtonClass = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40';

  const commit = () => { if (!footprintError) onCommit(); };

  const toggle = (key: keyof typeof open) => setOpen(previous => ({ ...previous, [key]: !previous[key] }));
  /** Whether EPSM has the construction's layers; without them, the engine simulates a generic layer instead. */
  const hasLayers = (name: string) => (epsm?.byName.get(name)?.layers ?? []).length > 0;

  /** A menu's constructions: those with layers, plus the current one. */
  const optionsFor = (type: ConstructionElement, current: string | undefined) => {
    const isOffered = (option: ConstructionOption) => option.value === current || hasLayers(option.value);
    const options = (epsm?.[type] ?? []).filter(isOffered);
    return current && !options.some(option => option.value === current) ? [{ value: current, label: `${current} (current)` }, ...options] : options;
  };

  return (
    <div className="fixed inset-0 z-50 pointer-events-none">
      <aside aria-label="Building inspector" onPointerDownCapture={e => { if ((e.target as HTMLInputElement).type === 'range') editor?.beginProperty(); }}
        onPointerUpCapture={e => { if ((e.target as HTMLInputElement).type === 'range') commit(); }}
        onBlurCapture={e => { if ((e.target as HTMLElement).matches('input,textarea')) commit(); }}
        onKeyDownCapture={e => { if (e.key === 'Enter' && (e.target as HTMLElement).matches('input') && !(e.target as HTMLElement).closest('[data-construction-form]')) (e.target as HTMLElement).blur(); }}
        onKeyUpCapture={e => { if ((e.target as HTMLInputElement).type === 'range') commit(); }}
        className={`model-inspector editor-inspector ${collapsed ? 'is-collapsed' : ''} pointer-events-auto fixed bottom-0 right-0 top-12 z-40 flex w-[304px] flex-col border-l border-slate-200 bg-white shadow-sm`}>
        <header className="sticky top-0 z-10 border-b border-slate-200 bg-white px-4 py-3">
          <div className="flex items-start justify-between">
            <div><h2 className="text-[13px] font-semibold text-slate-900">Building</h2><p className="mt-0.5 text-[11px] text-slate-500">{draft.name || 'Untitled building'}</p></div>
            <button type="button" className="editor-collapse text-xs text-blue-700" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>{collapsed ? 'Expand' : 'Collapse'}</button>
            <button type="button" aria-label="Close inspector" onClick={onCancel} className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
          </div>
          <div className="editor-metrics mt-3 grid grid-cols-2 gap-2 rounded-md bg-slate-50 p-2.5">
            <div><div className="text-[10px] text-slate-500">GFA</div><div className="text-[13px] font-semibold tabular-nums text-slate-800">{metrics.grossFloorArea.toFixed(1)} m²</div></div>
            <div><div className="text-[10px] text-slate-500">Total height</div><div className="text-[13px] font-semibold tabular-nums text-slate-800">{metrics.totalHeight.toFixed(1)} m</div></div>
            <div><div className="text-[10px] text-slate-500">Footprint</div><div className="text-[13px] font-semibold tabular-nums text-slate-800">{metrics.footprintArea.toFixed(1)} m²</div></div>
            <div><div className="text-[10px] text-slate-500">Floors</div><div className="text-[13px] font-semibold tabular-nums text-slate-800">{draft.floors}</div></div>
          </div>
        </header>

        <div className="custom-scrollbar flex-1 overflow-y-auto px-4">
          {editor && <>
            <div className="editor-building-actions" role="group" aria-label="Building actions">
              <button type="button" disabled={!hasResults} onClick={onViewResults}><Eye size={14} />View results</button>
              <button type="button" onClick={editor.deleteSelectedBuilding}><Trash2 size={14} />Delete building</button>
            </div>
            {!hasResults && (draftOf !== undefined
              ? <p className="editor-results-hint" role="status">This draft has no results yet. Run studies to make it a new option, or reinstate “{draftOf}” to see its results. Your changes are kept as a draft.</p>
              : resultsChangedSince !== undefined
              ? <p className="editor-results-hint" role="status">The design has changed since the run “{resultsChangedSince}”, so its results are hidden. Undo your changes to see them again, or run studies to update them.</p>
              : ranBeforeSnapshotAt !== undefined
                ? <p className="editor-results-hint" role="status">{ranBeforeSnapshotStudies ? `This option's ${ranBeforeSnapshotStudies} ran` : 'This option ran'} on {ranBeforeSnapshotAt}, before it was saved. Saved work doesn't keep results: run studies to see them again.</p>
                : <p className="editor-results-hint">No current results. Run studies to view analysis.</p>)}
          </>}
          <Section title="Identity" open={open.identity} onToggle={() => toggle('identity')}>
            <Field label="Name"><input className={inputClass} value={draft.name} onChange={event => onChange({ ...draft, name: event.target.value })} /></Field>
            <Field label="Description"><textarea className={`${inputClass} h-16 resize-none py-2`} value={draft.description} onChange={event => onChange({ ...draft, description: event.target.value })} /></Field>
          </Section>

          <Section title="Form & Massing" open={open.massing} onToggle={() => toggle('massing')}>
            <Field label={`Floors · ${draft.floors}`}><input aria-label="Floors" type="range" min="1" max="50" value={draft.floors} onChange={event => onChange({ ...draft, floors: Number(event.target.value) })} className="model-range w-full" /></Field>
            <Field label={`Floor height · ${draft.floorHeight.toFixed(1)} m`}><input aria-label="Floor height" type="range" min="2.5" max="6" step="0.1" value={draft.floorHeight} onChange={event => onChange({ ...draft, floorHeight: Number(event.target.value) })} className="model-range w-full" /></Field>
            <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-600">
              Choose Reshape to drag points or insert a point anywhere on an edge. Select a point and press Delete to remove it.
              <div className="mt-1 font-medium">{draft.points.length} vertices · {metrics.footprintArea.toFixed(1)} m² footprint</div>
            </div>
            {footprintError && <p role="alert" className="text-[11px] font-medium text-rose-600">{footprintError}</p>}
            <div>
              <div className="mb-2 text-[11px] font-medium text-slate-600">Building color</div>
              <div className="grid grid-cols-4 gap-2">
                {MUTED_COLORS.map(color => <button key={color.name} type="button" aria-label={color.name} title={color.name} onClick={() => onChange({ ...draft, color: color.value })} className={`h-7 rounded-md border-2 ${draft.color === color.value ? 'border-blue-600 ring-2 ring-blue-100' : 'border-white ring-1 ring-slate-200'}`} style={{ backgroundColor: `#${color.value.toString(16).padStart(6, '0')}` }} />)}
              </div>
            </div>
          </Section>

          <Section title="Façade" open={open.facade} onToggle={() => toggle('facade')}>
            <Field label={`Window-to-wall ratio · ${Math.round((draft.window_to_wall_ratio ?? DEFAULT_FACADE_PARAMETERS.wwr) * 100)}%`}><input aria-label="Window-to-wall ratio" type="range" min="0" max="0.95" step="0.01" value={draft.window_to_wall_ratio} onChange={event => onChange({ ...draft, window_to_wall_ratio: Number(event.target.value) })} className="model-range w-full" /></Field>
            <label className="flex items-center gap-2 text-[11px] text-slate-700"><input type="checkbox" checked={draft.window_overhang ?? false} onChange={event => onChange({ ...draft, window_overhang: event.target.checked })} /> Additional window overhang</label>
            {draft.window_overhang && <Field label={`Additional depth · ${(draft.window_overhang_depth ?? 0).toFixed(2)} m (total ${((draft.window_overhang_depth ?? 0) + wallThickness).toFixed(2)} m)`}><input aria-label="Additional overhang depth" type="range" min="0" max="2" step="0.05" value={draft.window_overhang_depth ?? 0} onChange={event => onChange({ ...draft, window_overhang_depth: Number(event.target.value) })} className="model-range w-full" /></Field>}
            <p className="text-[10px] leading-4 text-slate-500">A {wallThickness.toFixed(2)} m wall-thickness overhang and side fins are always included.</p>
          </Section>

          <Section title="Constructions" open={open.constructions} onToggle={() => toggle('constructions')}>
            {/* While a form is open, a click beside its fields keeps the focus here, and these keys don't reach the editor. */}
            <div className="space-y-2 outline-none" tabIndex={isFormOpen ? -1 : undefined} onKeyDown={event => {
              if (!constructionForm || !['Delete', 'Backspace', 'Escape'].includes(event.key)) return;
              event.stopPropagation();
              if (event.key === 'Escape') closeConstructionForm(constructionForm.element);
            }}>
              {CONSTRUCTION_ELEMENTS.map(element => {
                const key = `${element}_construction` as const;
                const chosen = draft[key];
                const chosenCustom = typeof chosen === 'object' ? chosen : undefined;
                const projectConstructions = customConstructions[element];
                const listed = projectConstructions.find(construction => construction.name === chosenCustom?.name);
                // The building can have another version than the project, e.g. from a reinstated option. The menu offers it while it's used.
                const unlistedVersion = chosenCustom && !(listed && isSameConstruction(listed, chosenCustom)) ? chosenCustom : undefined;
                const customOptions = projectConstructions.map(construction => ({ value: customValue(construction), label: construction.name, construction }));
                if (unlistedVersion) {
                  const position = listed ? projectConstructions.indexOf(listed) + 1 : customOptions.length;
                  customOptions.splice(position, 0, { value: UNLISTED_VERSION, label: `${unlistedVersion.name} (${listed ? 'older version' : 'deleted'})`, construction: unlistedVersion });
                }
                const penLabel = unlistedVersion ? `New construction from “${unlistedVersion.name}”` : `Edit “${chosenCustom?.name}”`;
                const options = optionsFor(element, typeof chosen === 'string' ? chosen : undefined);
                const properties = epsm && constructionProperties(epsm, element, chosen);
                const infoId = `${element}-construction-info`;
                const title = `${element[0].toUpperCase()}${element.slice(1)}`;
                const form = constructionForm?.element === element ? constructionForm : null;
                /** Use the menu's choice: a custom construction or an EPSM name. */
                const choose = (value: string) => {
                  onChange({ ...draft, [key]: customOptions.find(option => option.value === value)?.construction ?? value });
                };
                return (
                  <div key={element}>
                    <div className="flex items-end gap-1.5">
                      <div className="min-w-0 flex-1">
                        <Field label={title}>
                          <select ref={menu => { constructionMenus.current[element] = menu; }} aria-describedby={properties ? infoId : undefined} disabled={isFormOpen} title={isFormOpen ? FORM_OPEN : undefined} className={`${inputClass} disabled:cursor-not-allowed disabled:opacity-40`} value={unlistedVersion ? UNLISTED_VERSION : chosenCustom ? customValue(chosenCustom) : chosen as string | undefined} onChange={event => choose(event.target.value)}>
                            {customOptions.length > 0 && <optgroup label="Custom constructions">{customOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</optgroup>}
                            {customOptions.length > 0
                              ? <optgroup label="Default constructions">{options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</optgroup>
                              : options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                          </select>
                        </Field>
                      </div>
                      {chosenCustom && <button type="button" aria-label={penLabel} title={isFormOpen ? FORM_OPEN : penLabel} disabled={isFormOpen} onClick={() => setConstructionForm({ element, mode: unlistedVersion ? 'copy' : 'edit' })} className={iconButtonClass}><Pencil className="h-3.5 w-3.5" /></button>}
                      <button type="button" aria-label={`New ${element} construction`} title={isFormOpen ? FORM_OPEN : `New ${element} construction`} disabled={isFormOpen} onClick={() => setConstructionForm({ element, mode: 'new' })} className={iconButtonClass}><Plus className="h-3.5 w-3.5" /></button>
                    </div>
                    {form
                      ? <CustomConstructionForm key={form.mode} element={element} isEdit={form.mode === 'edit'} start={form.mode === 'new' ? undefined : chosenCustom} inputClass={inputClass}
                        takenNames={projectConstructions.map(construction => construction.name)}
                        usedBy={chosenCustom && countBuildingsUsing?.(element, chosenCustom)}
                        onDelete={form.mode === 'edit' && chosenCustom ? () => { closeConstructionForm(element); onDeleteCustomConstruction?.(element, chosenCustom); } : undefined}
                        onCancel={() => closeConstructionForm(element)}
                        onSave={construction => {
                          closeConstructionForm(element);
                          if (form.mode === 'edit' && chosenCustom) onEditCustomConstruction?.(element, chosenCustom, construction);
                          else onAddCustomConstruction?.(element, construction);
                        }} />
                      : properties && <ConstructionSummary id={infoId} element={element} properties={properties} />}
                  </div>
                );
              })}
            </div>
          </Section>

          <Section title="Program" open={open.program} onToggle={() => toggle('program')}>
            <Field label="Building program"><select className={inputClass} value={draft.building_program} onChange={event => onChange({ ...draft, building_program: event.target.value })}>{BUILDING_PROGRAMS.map(value => <option key={value}>{value}</option>)}</select></Field>
            <Field label="Structural system"><select className={inputClass} value={draft.structural_system} onChange={event => onChange({ ...draft, structural_system: event.target.value })}>{STRUCTURAL_SYSTEMS.map(value => <option key={value}>{value}</option>)}</select></Field>
          </Section>

          <Section title="Systems" open={open.systems} onToggle={() => toggle('systems')}>
            {/* Not used yet (#178): the engine always simulates an ideal system. Natural ventilation is hidden until it's modelled (#179). */}
            <Field label="HVAC · not used yet"><select disabled aria-describedby="hvac-not-used-note" className={`${inputClass} cursor-not-allowed opacity-60`} value={HVAC_SYSTEMS[0]}>{HVAC_SYSTEMS.map(value => <option key={value}>{value}</option>)}</select></Field>
            <p id="hvac-not-used-note" className="text-[10px] leading-4 text-slate-500">Energy studies use an ideal system with unlimited heating and cooling.</p>
          </Section>
        </div>

      </aside>
    </div>
  );
};
