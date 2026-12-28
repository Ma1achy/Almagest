import { carried, type Common } from '../../../../universe/common';
import type { Body, StarSystem } from '../../../../universe/systems/record';
import { hasPlants, livingPlanet } from '../../../land/planet-sites/living/of-body';
import { globeOf } from '../../../land/planet-sites/living/ground/relief';
import type { Here } from '../../../land/planet-sites/living/ground/causes';
import { faceOf } from '../../../../core/math/geometry/cube';
import { growthOf } from '../../flora/sites/grown';
import { type Land, landOf, taken } from './claim';
import type { LandName } from './needs';

export const WORDS: Readonly<Record<LandName, string>> = {
  limn: 'Trees turned to a low red sun', vesper: 'Fan plants in lasting dusk', sel: 'Glass spars on cold steppe', pane: 'Shade plants in a desert', dyad: 'Gold and dark leaves under two suns', lyre: 'Low plants in dry wind', fungus: 'Wood of fungi', floor: 'Undergrowth in warm shade',
  tethra: 'Lamp trees', umbra: 'Meadows with lamps', ebb: 'Trees on a tidal shore', salina: 'Crusts and horns on salt', keel: 'Low plants under strong pull', halyard: 'Fog wood in hot thick air', mere: 'Wax plates by methane', nox: 'Lamp plants without a sun',
};
export function landOn(s: StarSystem, b: Body, how: Common): Land | null {
  if (b.make !== 'sea') return null;
  const imagined = carried(s, b, 'imagined', how); if (imagined === null) return null;
  const p = livingPlanet(s, { ...b, carries: { ...b.carries, imagined } }); return hasPlants(p) ? landOf(p.imagined, p, p.past?.star ?? 5772) : null;
}
export interface Spot { lat: number; lon: number; held: number }
const LEAST = 0.3, GOOD = 0.85, LOOKS = 2500, ASKS = 160;
export function spotOn(s: StarSystem, b: Body, how: Common): Spot | null {
  const land = landOn(s, b, how); if (!land) return null;
  const p = livingPlanet(s, b), R = b.radius, { causes } = growthOf({ planet: p, radiusM: R, globe: globeOf(p, R), grown: true }), n = land.needs, mid = (r: readonly number[]) => (r[1]! + Math.min(r[2]!, 1)) / 2;
  const fit: Here = { x: 0, y: 0, h: n.shore ? n.shore[1] : 40, gx: 0, gy: 0, T: (n.T[1] + n.T[2]) / 2, wet: mid(n.wet), soil: 1, whole: 1, snow: 0, rock: 0, swing: 0, bank: 30, salt: 0, age: 0, warmth: 0, water: 0, years: 0, floraA: 0, floraB: 0, floraC: 0, grass: 0 };
  const all = Array.from({ length: LOOKS }, (_, i) => { const z = 1 - (2 * i + 1) / LOOKS, r = Math.sqrt(1 - z * z), a = i * 2.399963, d: [number, number, number] = [r * Math.cos(a), r * Math.sin(a), z]; return { d, k: taken(land, fit, d) }; }).filter(x => x.k > 0.5).sort((x, y) => y.k - x.k);
  let best: Spot | null = null;
  const step = Math.max(1, all.length / ASKS);
  for (let i = 0; i < all.length && (best?.held ?? 0) < GOOD; i += step) {
    const { d } = all[Math.floor(i)]!, f = faceOf([...d]), [x, y] = causes.onFace(f.face, f.u, f.v), held = taken(land, causes.at(f.face, x, y), d);
    if (held > Math.max(LEAST, best?.held ?? 0)) best = { lat: Math.asin(d[2]) * 180 / Math.PI, lon: Math.atan2(d[1], d[0]) * 180 / Math.PI, held };
  }
  return best;
}
