// How the design history draws its tree: the connectors and where branches go. The defaults are what users see; the
// dev menu (dev server only) switches them to compare, and the choice is remembered in this browser.
import { useSyncExternalStore } from 'react';
import type { DesignTreeBranches } from './designTree';

/** How an edge between two options is drawn: a smooth S-curve or a square elbow. */
export type DesignTreeConnectors = 'curve' | 'elbow';

export interface DesignTreeSettings { connectors: DesignTreeConnectors; branches: DesignTreeBranches }

export const DESIGN_TREE_DEFAULTS: DesignTreeSettings = { connectors: 'curve', branches: 'below' };

const STORAGE_KEY = 'heath.dev.designTree';

/** The remembered settings, or the defaults if there are none (or storage can't be read). */
const readStored = (): DesignTreeSettings => {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<DesignTreeSettings>;
    return {
      connectors: stored.connectors === 'elbow' ? 'elbow' : DESIGN_TREE_DEFAULTS.connectors,
      branches: stored.branches === 'alternating' || stored.branches === 'balanced' ? stored.branches : DESIGN_TREE_DEFAULTS.branches,
    };
  } catch {
    return DESIGN_TREE_DEFAULTS;
  }
};

let current = readStored();
const listeners = new Set<() => void>();

/** The settings now. */
export const getDesignTreeSettings = () => current;

/** Change some settings, remember them in this browser, and redraw what uses them. */
export const setDesignTreeSettings = (change: Partial<DesignTreeSettings>) => {
  current = { ...current, ...change };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(current)); } catch { /* not remembered; still applies */ }
  listeners.forEach(listener => listener());
};

/** The settings, for a component that redraws when they change. */
export const useDesignTreeSettings = () => useSyncExternalStore(
  listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  getDesignTreeSettings,
);
