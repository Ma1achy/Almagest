import type { ProceduralGalaxyParams } from '../../../makers/cosmos/galaxy/types';
import { ALL_SCENARIOS } from '../../../makers/cosmos/galaxy/presets';
import { galaxyScale } from '../../../makers/cosmos/galaxy/scene/units';

const UNWRITTEN = ['mNode1Deg', 'mNode2Deg', 'localIsm', 'localBubble', 'solarNeighbourhood', 'molecularRing', 'outerRing', 'nuclearRing', 'nuclearBar', 'barAgeGyr',
  'lookbackGyr', 'stellarTimeMyr', 'tidalProgenitor', 'enablePopulationStars', 'placements', 'flows'] as const satisfies readonly (keyof ProceduralGalaxyParams)[];
const same = (a: unknown, b: unknown) => a === b || typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(a)) || JSON.stringify(a) === JSON.stringify(b);
export function fillOld(state: { whole?: 1; params: ProceduralGalaxyParams }): boolean {
  if (state.whole) return true;
  const { params } = state;
  const apart = (of: ProceduralGalaxyParams) => { const keys = Object.keys(of).filter(k => k in params && !['nStellar', 'nDustEmit', 'qualityTier'].includes(k)) as (keyof ProceduralGalaxyParams)[]; return keys.filter(k => !same(of[k], params[k])).length / Math.max(1, keys.length); };
  const scene = ALL_SCENARIOS.filter(s => s.params.seed === params.seed).map(s => ({ s, d: apart(s.params) })).sort((a, b) => a.d - b.d)[0];
  if (!scene || scene.d > .34) return false;
  for (const k of UNWRITTEN) if (params[k] === undefined && scene.s.params[k] !== undefined) Object.assign(params, { [k]: structuredClone(scene.s.params[k]) });
  const { kpcPerUnit, ...own } = params;
  if (kpcPerUnit !== undefined && scene.s.params.kpcPerUnit === undefined && same(galaxyScale(own), kpcPerUnit)) delete params.kpcPerUnit;
  return true;
}
export function markWhole(params: ProceduralGalaxyParams): { whole?: 1 } {
  const copy = structuredClone(params), known = fillOld({ params: copy });
  return known && JSON.stringify(copy) === JSON.stringify(params) ? {} : { whole: 1 };
}
