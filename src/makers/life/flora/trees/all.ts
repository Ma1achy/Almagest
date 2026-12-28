import type { Vector3 } from '../kit';
import { ALIEN_TREES } from '../../alien/species/trees';
import { COUSIN_TREES } from '../../alien/site-catalogue/cousins';
import { HOLM_TREES } from './invent';
import { isWild, wildNamed } from './wild';
import '../growth/flora';
import '../growth/species/varieties';
import { people } from '../growth/species/invent';
import { AGE_PLANTS } from '../growth/ages';
import '../forest/elsewhere';
import '../forest/more';
import '../forest/more-places';
import '../places/index';
import { BUSHES, SPECIES } from '../growth/species';
import type { Species as TreeSpecies } from '../growth/grow';
export type { TreeSpecies };

const PEOPLE: readonly Parameters<typeof people>[] = [['dusk', { T: 14, wet: 0.75, swing: 1, g: 0.45, air: 2.5, star: 3150, sun: 0.7 }, 5, 3], ['gale', { T: 9, wet: 0.6, wind: 0.96, star: 7600 }, 4, 9], ['mist', { T: 15, wet: 0.93, swing: 3, wind: 0.3 }, 4, 3], ['rain', { T: 26, wet: 0.9, swing: 3 }, 6]];
for (const [kind, at, n, seed] of PEOPLE) people(kind, at, n, seed);
export const TREES: Readonly<Record<string, TreeSpecies>> = new Proxy<Record<string, TreeSpecies>>({ ...SPECIES, ...BUSHES, ...ALIEN_TREES, ...HOLM_TREES, ...COUSIN_TREES }, { get: (all, k) => typeof k === 'string' && isWild(k) ? wildNamed(k) : all[k as string] });
export const INVENTED: ReadonlySet<string> = new Set([...Object.keys(ALIEN_TREES), ...Object.keys(COUSIN_TREES), ...AGE_PLANTS, ...PEOPLE.flatMap(([kind, , n]) => Array.from({ length: n }, (_, i) => `${kind}-${i + 1}`))]);
// source: ESTIMATE, flower/fruit reflectance
const TIPS: Record<string, [Vector3, number]> = { gorse: [[0.62, 0.42, 0.012], 0.6], hawthorn: [[0.66, 0.63, 0.58], 0.45], apple: [[0.64, 0.50, 0.53], 0.5], rowan: [[0.52, 0.09, 0.015], 0.12], holly: [[0.42, 0.018, 0.012], 0.1], 'sea-buckthorn': [[0.62, 0.25, 0.012], 0.25], elder: [[0.64, 0.63, 0.50], 0.4], 'dog-rose': [[0.62, 0.36, 0.42], 0.55], rhododendron: [[0.42, 0.13, 0.36], 0.6], creosote: [[0.64, 0.50, 0.02], 0.5], ocotillo: [[0.55, 0.055, 0.015], 0.5], tamarisk: [[0.52, 0.33, 0.37], 0.5], lavender: [[0.20, 0.15, 0.40], 0.5], rosemary: [[0.30, 0.31, 0.55], 0.5] };
export function tipPaint(S: TreeSpecies): { refl: Vector3; tran?: Vector3; rough: number } | null {
  const k = S.shoot.extra?.kind, q = S.tips ?? TIPS[S.name];
  if (!k) return null;
  if (q) return { refl: q[0], tran: q[0].map(v => v * q[1]) as Vector3, rough: k === 'berry' ? 0.22 : 0.6 };
  return k === 'blossom' || k === 'umbel' ? { refl: [0.60, 0.50, 0.53], tran: [0.33, 0.25, 0.28], rough: 0.7 } : k === 'thorn' ? { refl: [0.42, 0.36, 0.28], rough: 0.5 } : { refl: [0.20, 0.125, 0.07], rough: 0.7 };
}
