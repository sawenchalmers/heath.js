// The form for a custom construction (#110), shown in the building panel under the element's menu.
import React, { useId, useState } from 'react';
import { EXPLANATIONS } from '../config/explanations';
import { CUSTOM_CONSTRUCTION_LIMITS, readCustomConstruction, type NumberLimit } from '../services/CustomConstructions';
import type { ConstructionElement, CustomConstruction, ThermalMass } from '../types/building';

interface CustomConstructionFormProps {
  element: ConstructionElement;
  /** Whether saving changes `start`, or makes a new construction. */
  isEdit: boolean;
  /** The construction the form starts from; without it, the form starts empty. */
  start?: CustomConstruction;
  /** Names the element's menu already has, which a new construction can't take. */
  takenNames: readonly string[];
  inputClass: string;
  onSave: (construction: CustomConstruction) => void;
  /** Delete the construction being edited, after a confirmation in the form; without it, there is no Delete button. */
  onDelete?: () => void;
  /** How many buildings use the construction being edited, for the confirmation. */
  usedBy?: number;
  onCancel: () => void;
}

const labelClass = 'block truncate text-[10px] leading-4 text-slate-600';

/** Keeps the browser from filling in contact details, e.g. a phone number: Chrome ignores "off" for those, but not a value it doesn't know. */
const NO_AUTOFILL = 'heath-construction';

const NAME_TAKEN = 'There is already a construction with this name.';

/** Whether a text is a number, or the start of one, so the number fields take nothing else; only GWP can be negative. */
const isNumberSoFar = (text: string, canBeNegative: boolean) => (canBeNegative ? /^-?\d*[.,]?\d*$/ : /^\d*[.,]?\d*$/).test(text);

/** A typed number, with a decimal point or comma; undefined when empty, NaN when it isn't a number. */
const parseNumber = (text: string) => text === '' ? undefined : Number(text.replace(',', '.'));

/** Whether typing on can still bring a number that is outside its range into it, e.g. "0" or "0.0" on the way to "0.05". */
const canStillFit = (text: string, { min }: NumberLimit) => {
  const value = parseNumber(text);
  if (value === undefined || Number.isNaN(value)) return true;
  const decimals = text.split(/[.,]/)[1];
  return value >= 0 && value < min && (decimals === undefined || value + 10 ** -decimals.length > min);
};

/** The name itself if it's free, otherwise with the next free number: "Wall 1" gives "Wall 2", "Straw wall" gives "Straw wall 2". */
const freeName = (name: string, takenNames: readonly string[]) => {
  if (!takenNames.includes(name)) return name;
  const [, base, lastNumber] = name.match(/^(.*?)(?: (\d+))?$/)!;
  let number = Number(lastNumber ?? 1) + 1;
  while (takenNames.includes(`${base} ${number}`)) number += 1;
  return `${base} ${number}`;
};

export const CustomConstructionForm: React.FC<CustomConstructionFormProps> = ({ element, isEdit, start, takenNames, inputClass, onSave, onDelete, usedBy = 0, onCancel }) => {
  const isWindow = element === 'window';
  const [name, setName] = useState(() => isEdit && start ? start.name : freeName(start?.name ?? `${element[0].toUpperCase()}${element.slice(1)} 1`, takenNames));
  const [thermalMass, setThermalMass] = useState<ThermalMass>(start?.thermalMass ?? 'medium');
  const [numbers, setNumbers] = useState({
    uValue: start?.uValue.toString() ?? '', gValue: start?.gValue?.toString() ?? '',
    thicknessMm: start?.thicknessMm?.toString() ?? '', gwp: start?.gwp?.toString() ?? '',
  });
  const [focused, setFocused] = useState<keyof typeof numbers | null>(null);
  /** Whether the form asks to confirm deleting; null until Delete is clicked. */
  const [confirmingDelete, setConfirmingDelete] = useState<boolean | null>(null);
  const formId = useId();
  const limits = CUSTOM_CONSTRUCTION_LIMITS[element];
  const nameIsTaken = !(isEdit && name.trim() === start?.name) && takenNames.includes(name.trim());

  /** The construction as filled in, or null while something is missing or outside its range. */
  const readForm = () => {
    try {
      return readCustomConstruction(element, {
        name, uValue: parseNumber(numbers.uValue), gwp: parseNumber(numbers.gwp),
        ...(isWindow ? { gValue: parseNumber(numbers.gValue) } : { thicknessMm: parseNumber(numbers.thicknessMm), thermalMass }),
      });
    } catch {
      return null;
    }
  };
  const construction = nameIsTaken ? null : readForm();
  const save = () => { if (construction) onSave(construction); };

  /** One number field. Its range shows below while you're in it, and in red as long as the number is outside it. */
  const numberField = (field: keyof typeof numbers, label: string, explanation: string) => {
    const limit = limits[field]!;
    const text = numbers[field];
    const value = parseNumber(text);
    const isOutside = value !== undefined && !(value >= limit.min && value <= limit.max);
    const isWrong = isOutside && !(focused === field && canStillFit(text, limit));
    const rangeId = `${formId}-${field}`;
    return (
      <div>
        <label className="block space-y-1" title={explanation}>
          <span className={labelClass}>{label}</span>
          <input type="text" inputMode="decimal" autoComplete={NO_AUTOFILL} placeholder={limit.required ? undefined : 'Optional'} className={inputClass} value={text}
            data-incomplete={isOutside || (limit.required && value === undefined)} aria-invalid={isWrong} aria-describedby={rangeId} onFocus={() => setFocused(field)} onBlur={() => setFocused(null)}
            onChange={event => {
              const typed = event.target.value.trim();  // a pasted number can have spaces around it
              if (isNumberSoFar(typed, limit.min < 0)) setNumbers({ ...numbers, [field]: typed });
            }} />
        </label>
        {/* The line is always there, so the form doesn't jump. */}
        <p id={rangeId} className={`h-4 text-[10px] leading-4 ${isWrong ? 'text-red-700' : 'text-slate-500'}`}>{(focused === field || isWrong) && `${limit.min} to ${limit.max}`}</p>
      </div>
    );
  };

  return (
    <div data-construction-form role="group" aria-label={`${isEdit ? 'Edit' : 'New'} ${element} construction`} className="mt-2 space-y-2 rounded-md border border-slate-200 bg-slate-50 p-2"
      onKeyDown={event => {
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
          event.preventDefault();  // saving moves the focus to the menu, which would get the key too
          if (construction) save();
          else event.currentTarget.querySelector<HTMLInputElement>('[data-incomplete="true"]')?.focus();
        }
        if (event.key === 'Escape') { event.stopPropagation(); if (confirmingDelete) setConfirmingDelete(false); else onCancel(); }
      }}>
      <label className="block space-y-1">
        <span className={labelClass}>Name</span>
        <input type="text" autoFocus autoComplete={NO_AUTOFILL} data-incomplete={nameIsTaken || !name.trim()} className={inputClass} value={name} onFocus={event => { if (!isEdit) event.target.select(); }} onChange={event => setName(event.target.value)} />
      </label>
      {nameIsTaken && <p role="alert" className="text-[10px] leading-4 text-red-700">{NAME_TAKEN}</p>}
      <div className="grid grid-cols-2 gap-x-2">
        {numberField('uValue', 'U-value [W/m²K]', EXPLANATIONS.uValue)}
        {isWindow
          ? numberField('gValue', 'g-value [–]', EXPLANATIONS.gValue)
          : <label className="block space-y-1" title={EXPLANATIONS.thermalMass}>
            <span className={labelClass}>Thermal mass</span>
            <select className={inputClass} value={thermalMass} onChange={event => setThermalMass(event.target.value as ThermalMass)}>
              <option value="light">Light</option><option value="medium">Medium</option><option value="heavy">Heavy</option>
            </select>
          </label>}
        {!isWindow && numberField('thicknessMm', 'Thickness [mm]', element === 'wall' ? EXPLANATIONS.wallThickness : EXPLANATIONS.otherThickness)}
        {numberField('gwp', 'GWP [kg CO₂e/m²]', EXPLANATIONS.gwp)}
      </div>
      {confirmingDelete ? (
        <div role="group" aria-label={`Delete “${start?.name}”?`} className="border-t border-slate-200 pt-2">
          <div className="text-[12px] font-semibold text-slate-900">Delete “{start?.name}”?</div>
          <p className="mt-0.5 text-[11px] leading-4 text-slate-500">{usedBy === 1 ? '1 building uses it and will revert to the default construction.' : `${usedBy} buildings use it and will revert to the default construction.`}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={onDelete} className="h-7 rounded-md bg-slate-900 px-2.5 text-[11px] font-semibold text-white hover:bg-slate-700">Delete</button>
            <button type="button" autoFocus onClick={() => setConfirmingDelete(false)} className="h-7 rounded-md border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900">Cancel</button>
          </div>
        </div>
      ) : (
        <div className="flex justify-end gap-2">
          {/* Takes the focus back when the confirmation is cancelled. */}
          {onDelete && <button type="button" autoFocus={confirmingDelete === false} onClick={() => setConfirmingDelete(true)} className="mr-auto h-7 rounded-md px-2 text-[11px] text-red-700 hover:bg-slate-200">Delete</button>}
          <button type="button" onClick={onCancel} className="h-7 rounded-md px-2 text-[11px] text-slate-600 hover:bg-slate-200">Cancel</button>
          <button type="button" onClick={save} disabled={!construction} title={construction ? undefined : nameIsTaken ? NAME_TAKEN : 'Fill in all required values within their ranges.'} className="h-7 rounded-md bg-slate-900 px-3 text-[11px] font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40">Save</button>
        </div>
      )}
    </div>
  );
};
