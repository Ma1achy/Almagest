import { isComposed } from '../../../scene/galaxy-spec';
import { type ProceduralGalaxyParams } from '../../../types';

export function starInputs(p: ProceduralGalaxyParams, gasColumn = false) {
  return JSON.stringify(isComposed(p) ? p : {
    ...p, nFgStars: 0, nDustEmit: 0, enableFractalDust: undefined,
    dust: gasColumn ? undefined : p.dust,
  });
}
