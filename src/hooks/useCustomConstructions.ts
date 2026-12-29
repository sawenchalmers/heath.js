import { useEffect, useState } from 'react';
import { designExplorationService } from '../services/DesignExplorationService';
import type { CustomConstructionLists } from '../services/CustomConstructions';
import type { WorkspaceSideEffects } from '../utils/workspaceHistory';

/** Change the project's custom constructions to `after`, as part of an undo step; none when they stay the same. */
export const constructionListChange = (after: CustomConstructionLists): WorkspaceSideEffects | undefined => {
  const before = designExplorationService.getConstructions();
  if (after === before) return undefined;
  return { undo: () => designExplorationService.setConstructions(before), apply: () => designExplorationService.setConstructions(after) };
};

/** The project's custom constructions (#110), kept with the design history. */
export const useCustomConstructions = (): CustomConstructionLists => {
  const [lists, setLists] = useState(() => designExplorationService.getConstructions());
  useEffect(() => {
    const update = () => setLists(designExplorationService.getConstructions());
    designExplorationService.addListener(update);
    return () => designExplorationService.removeListener(update);
  }, []);
  return lists;
};
