/**
 * Which land of imagined life a generated world has, and a place on it where it stands: for whoever looks for worlds and has none before the eye (Find). By the very laws that grow it, and nothing is grown.
 * `landOn` takes microseconds and says which land would live there; `spotOn` asks the world's own map, a few seconds with making it, so in a worker: null where that land has no ground after all.
 */
import { carried, type Common } from '../../universe/common';
import type { Body, StarSystem } from '../../universe/systems/record';
import { livingPlanet } from '../../photometric/body/system';
import { type Planet, wet } from '../../photometric/body/living/record';
import { globeOf } from '../../photometric/body/living/relief';
import type { Here } from '../../photometric/body/living/causes';
import { faceOf } from '../../photometric/body/land/cube';
import { growthOf } from '../../flora/sites/grown';
import { type Land, landOf, taken } from './claim';
import type { LandName } from './needs';

/** What one sees there, in few plain words. */
export const WORDS: Readonly<Record<LandName, string>> = {
  limn: 'Trees turned to a low red sun', vesper: 'Fan plants in lasting dusk', sel: 'Glass spars on cold steppe', pane: 'Shade plants in a desert', dyad: 'Gold and dark leaves under two suns', lyre: 'Low plants in dry wind', fungus: 'Wood of fungi', floor: 'Undergrowth in warm shade',
  tethra: 'Lamp trees', umbra: 'Meadows with lamps', ebb: 'Trees on a tidal shore', salina: 'Crusts and horns on salt', keel: 'Low plants under strong pull', halyard: 'Fog wood in hot thick air', mere: 'Wax plates by methane', nox: 'Lamp plants without a sun',
};
/** Whether plants grow by causes on it at all (body/system.ts `history`). */
const grown = (b: Body, p: Planet) => b.make === 'sea' && wet(p) && (p.gases.o2 ?? 0) > 0.02;
/** The land of a body's imagined life, under the universe's setting or a bookmark's own; null: none. */
export function landOn(s: StarSystem, b: Body, how: Common): Land | null {
  if (b.make !== 'sea') return null;
  const imagined = carried(s, b, 'imagined', how); if (imagined === null) return null;
  const p = livingPlanet(s, { ...b, carries: { ...b.carries, imagined } }); return grown(b, p) ? landOf(p.imagined, p, p.past?.star ?? 5772) : null;
}
export interface Spot { lat: number; lon: number; /** How thick it stands there, 0 to 1. */ held: number }
/** Best at least this, and enough when so good. */
const LEAST = 0.3, GOOD = 0.85, LOOKS = 2500, ASKS = 160;
/** A place where it stands thick, degrees on the body's ground axes, the same always. */
export function spotOn(s: StarSystem, b: Body, how: Common): Spot | null {
  const land = landOn(s, b, how); if (!land) return null;
  const p = livingPlanet(s, b), R = b.radius, { causes } = growthOf({ planet: p, radiusM: R, globe: globeOf(p, R), grown: true }), n = land.needs, mid = (r: readonly number[]) => (r[1]! + Math.min(r[2]!, 1)) / 2;
  // Its patches first, for they cost nothing: as if every place suited it. Then the map is asked at the best of them.
  const fit = { h: n.shore ? n.shore[1] : 40, gx: 0, gy: 0, T: (n.T[1] + n.T[2]) / 2, wet: mid(n.wet), soil: 1, snow: 0, bank: 30, salt: 0 } as unknown as Here;
  const all = Array.from({ length: LOOKS }, (_, i) => { const z = 1 - (2 * i + 1) / LOOKS, r = Math.sqrt(1 - z * z), a = i * 2.399963, d: [number, number, number] = [r * Math.cos(a), r * Math.sin(a), z]; return { d, k: taken(land, fit, d) }; }).filter(x => x.k > 0.5).sort((x, y) => y.k - x.k);
  let best: Spot | null = null;
  // Spread over all patches: one side of the world may be sea or ice.
  const step = Math.max(1, all.length / ASKS);
  for (let i = 0; i < all.length && (best?.held ?? 0) < GOOD; i += step) {
    const { d } = all[Math.floor(i)]!, f = faceOf([...d]), [x, y] = causes.onFace(f.face, f.u, f.v), held = taken(land, causes.at(f.face, x, y), d);
    if (held > Math.max(LEAST, best?.held ?? 0)) best = { lat: Math.asin(d[2]) * 180 / Math.PI, lon: Math.atan2(d[1], d[0]) * 180 / Math.PI, held };
  }
  return best;
}
