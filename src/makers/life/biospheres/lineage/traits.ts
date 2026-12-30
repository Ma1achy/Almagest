import * as det from '../../../../core/math/det';
import { sat } from '../../../land/terrain/noise';
import { climateAt } from './planet/climate';
import { driftAt } from './planet/drift';
import { provinceK, type Atlas } from './planet/places';
import type { LineageWorld } from './planet/setting';
import { STEP_GYR, type Branch, type Guild } from './tree';

export interface Traits {
  readonly warmthC: number;
  readonly sizeClass: number;
  readonly dryness: number;
  readonly coat: number;
}
export const TRAIT_NAMES = ['warmthC', 'sizeClass', 'dryness', 'coat'] as const;

// source: PRIOR, how long a kind takes to settle to what its world asks (Estes & Arnold 2007, traits stay near an optimum over millions of years)
const SETTLE_GYR = 0.008;
const DRIFT_GYR = 0.012;
// source: PRIOR, how far traits wander about their optimum
const WANDER: Traits = { warmthC: 3, sizeClass: 0.14, dryness: 0.1, coat: 0.08 };
const SIZE: Readonly<Record<Guild, number>> = { mat: 0.1, weed: 0.4, sifter: 0.35, snapper: 0.6, plant: 0.55, rot: 0.3, grazer: 0.45, hunter: 0.55 };

function optimum(world: LineageWorld, atlas: Atlas, b: Branch, ageGyr: number): Traits {
  const p = atlas.provinces[b.home]!, climate = climateAt(world, ageGyr), warmthC = provinceK(world.seed, p, climate) - 273.15;
  // source: Bergmann 1847 (Blackburn and others 1999), bodies are larger in the cold; the slope is PRIOR
  const sizeClass = sat(SIZE[b.guild] + 0.004 * (15 - warmthC));
  const dryness = p.sea ? 0 : sat(0.45 + 0.012 * (warmthC - 15) - 0.0004 * p.heightM + 0.5 * (0.5 - climate.seaShare));
  return { warmthC, sizeClass, dryness, coat: sat((10 - warmthC) / 30) };
}

export function traitsAt(world: LineageWorld, atlas: Atlas, branches: ReadonlyMap<string, Branch>, id: string, ageGyr: number): Traits {
  const b = branches.get(id)!, born = b.bornStep * STEP_GYR, settled = optimum(world, atlas, b, ageGyr), at0 = optimum(world, atlas, b, born);
  const parent = b.parent && branches.has(b.parent) ? traitsAt(world, atlas, branches, b.parent, born) : at0;
  const faded = det.exp(-Math.max(0, ageGyr - born) / SETTLE_GYR);
  const of = (name: (typeof TRAIT_NAMES)[number]) => {
    const wander = (t: number) => WANDER[name] * driftAt(world.seed, `${name}:${id}`, t, DRIFT_GYR);
    return settled[name] + (parent[name] - at0[name]) * faded + wander(ageGyr) - wander(born) * faded;
  };
  const out = { warmthC: of('warmthC'), sizeClass: of('sizeClass'), dryness: of('dryness'), coat: of('coat') };
  return { warmthC: out.warmthC, sizeClass: sat(out.sizeClass), dryness: sat(out.dryness), coat: sat(out.coat) };
}
