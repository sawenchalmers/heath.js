import { useCallback, useMemo, useState } from 'react';
import { designExplorationService } from '../services/DesignExplorationService';
import { CONSTRUCTION_ELEMENTS, customConstructionsOf, replaceCustomConstruction } from '../services/CustomConstructions';
import type { BuildingModel, ConstructionElement, CustomConstruction } from '../types/building';
import type { DesignNode } from '../types/designExploration';

type ChosenConstructions = Pick<BuildingModel, `${ConstructionElement}_construction`>;

/**
 * Custom constructions the building panel offers (#110): those in the scene, then those chosen earlier in this
 * tab, then those in the design history's options and drafts. `currentOption` tells when the history has changed.
 */
export const useCustomConstructions = (buildings: readonly BuildingModel[], currentOption: DesignNode | undefined | null) => {
  // Chosen in this tab, so one that no building uses any more stays in the menus; only for the open design history.
  const [chosen, setChosen] = useState<{ generation: number; constructions: ChosenConstructions[] }>({ generation: -1, constructions: [] });
  const generation = designExplorationService.graphGeneration;

  const lists = useMemo(() => {
    const graph = designExplorationService.getGraph();
    return customConstructionsOf([
      ...buildings,
      ...(chosen.generation === generation ? chosen.constructions : []),
      ...graph.nodes.flatMap(node => node.buildings),
      ...(graph.drafts ?? []).flatMap(draft => draft.buildings),
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the history is read from its service; currentOption changes with it
  }, [buildings, chosen, generation, currentOption]);

  /** Keep the custom constructions of a changed building in the menus. */
  const remember = useCallback((draft: ChosenConstructions) => {
    const isNew = CONSTRUCTION_ELEMENTS.some(element => {
      const construction = draft[`${element}_construction`];
      return typeof construction === 'object' && !lists[element].includes(construction);
    });
    if (!isNew) return;
    const { wall_construction, floor_construction, roof_construction, window_construction } = draft;
    const constructions = { wall_construction, floor_construction, roof_construction, window_construction };
    setChosen(previous => ({ generation, constructions: [constructions, ...(previous.generation === generation ? previous.constructions : [])] }));
  }, [generation, lists]);

  /** Replace an edited construction in `models`, and in the ones kept for the menus. */
  const replace = useCallback((models: BuildingModel[], element: ConstructionElement, name: string, edited: CustomConstruction) => {
    setChosen(previous => ({ ...previous, constructions: replaceCustomConstruction(previous.constructions, element, name, edited) }));
    return replaceCustomConstruction(models, element, name, edited);
  }, []);

  return { lists, remember, replace };
};
