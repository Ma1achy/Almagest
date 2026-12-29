/**
 * Links and pictures made before 24 December 2026 lack some of the galaxy's parameters: they were never written. None of them has a control,
 * so nobody can have changed one by hand; where the scene is known, its own values are the ones that were there.
 */
import { ALL_SCENARIOS } from '../makers/galaxy/presets';
import { galaxyScale } from '../makers/galaxy/scene/units';
import type { PersistentGalaxyState, ProceduralGalaxyParams } from '../makers/galaxy/types';

const UNWRITTEN = ['mNode1Deg', 'mNode2Deg', 'localIsm', 'localBubble', 'solarNeighbourhood', 'molecularRing', 'outerRing', 'nuclearRing', 'nuclearBar', 'barAgeGyr',
  'lookbackGyr', 'stellarTimeMyr', 'tidalProgenitor', 'enablePopulationStars', 'placements', 'flows'] as const satisfies readonly (keyof ProceduralGalaxyParams)[];
const same = (a: unknown, b: unknown) => a === b || typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(a)) || JSON.stringify(a) === JSON.stringify(b);

/** Fills in what an old link could not say. False when it belongs to no known scene, and something may be missing. */
export function fillOld(state: PersistentGalaxyState): boolean {
  if (state.whole) return true;
  const { params } = state;
  // A scene is known by its seed. Values changed by hand stay; were most of them others, it would be another galaxy with the same seed.
  const apart = (of: ProceduralGalaxyParams) => { const keys = Object.keys(of).filter(k => k in params && !['nStellar', 'nDustEmit', 'qualityTier'].includes(k)) as (keyof ProceduralGalaxyParams)[]; return keys.filter(k => !same(of[k], params[k])).length / Math.max(1, keys.length); };
  const scene = ALL_SCENARIOS.filter(s => s.params.seed === params.seed).map(s => ({ s, d: apart(s.params) })).sort((a, b) => a.d - b.d)[0];
  if (!scene || scene.d > .34) return false;
  for (const k of UNWRITTEN) if (params[k] === undefined && scene.s.params[k] !== undefined) Object.assign(params, { [k]: structuredClone(scene.s.params[k]) });
  const { kpcPerUnit, ...own } = params;
  if (kpcPerUnit !== undefined && scene.s.params.kpcPerUnit === undefined && same(galaxyScale(own), kpcPerUnit)) delete params.kpcPerUnit;
  return true;
}
/** The mark of a link that must not be filled in: only where filling would change or refuse it, so that a short link stays short. */
export function markWhole(params: ProceduralGalaxyParams): { whole?: 1 } {
  const copy = structuredClone(params), known = fillOld({ params: copy } as PersistentGalaxyState);
  return known && JSON.stringify(copy) === JSON.stringify(params) ? {} : { whole: 1 };
}
