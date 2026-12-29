/**
 * Where on a generated world something that grows can be seen: for a search that leads there. Two questions, by the laws that grow it (grown.ts) and never by a list:
 *
 *   mayGrow(planet)              from the record alone, no map: which sorts its warmth lets live somewhere. Microseconds. It can say yes where the rain then falls elsewhere; it does not say no to what grows.
 *   findGround(living, sort)     from its slow map: a place where that sort truly stands, looked at plant by plant, or null. To be asked in a worker: the map must be there first (globeOf), then some seconds.
 *
 * Pure: the same world always leads to the same place.
 */
import { faceOf } from '../../photometric/body/land/cube';
import { grows, takes, type Living } from '../../photometric/body/living/relief';
import { A, broad, daylight, lapse, large, level, levelAt, readAt } from '../../photometric/body/living/globe';
import { wet, type Planet } from '../../photometric/body/living/record';
import { type V3, noise } from '../kit';
import { closure } from './causes/cause';
import { type Growth, causeFor, growthOf } from './grown';

/** Fungi, mats and animals are not among them: nothing puts any on a generated world yet. */
export const SORTS = ['forest', 'trees', 'bushes', 'grass'] as const;
export type Sort = (typeof SORTS)[number];

/** Which sorts the warmth of a world lets live somewhere on it. */
export function mayGrow(p: Planet): readonly Sort[] {
  if (!wet(p) || (p.gases.o2 ?? 0) <= 0.02) return [];
  // Level ground at the sea is the warmest there is, the coldest lies at the poles or in the dark.
  const at = p.still ? [levelAt(p, [1, 0, 0]), levelAt(p, [0.3, 0, 0])] : [0, 0.25, 0.5, 0.75, 1].map(z => level(p, z)), wood = Math.max(...at.map(T => grows(T, 1.5, 0, true).wood)), grass = Math.max(...at.map(T => grows(T, 0.8, 0, true).grass));
  if (Math.min(...at) > 273 + 48) return [];
  return SORTS.filter(s => s === 'grass' ? grass > 0.1 : s === 'forest' ? wood > 0.3 : wood > 0.1);
}

/** Places tried by the map alone; those of them asked for their causes, best first; and those looked at plant by plant, which takes some seconds each. */
const TRIED = 2400, ASKED = 40, LOOKED = 6;
/** Share of the ground at a place, on the slow map: closed wood and open growth. */
function mapped(w: Living, d: V3): { wood: number; grass: number } | null {
  const p = w.planet, h = broad(large(p, d), w.globe.shore, p); if (h < 15 || h > 3500) return null;
  const T = readAt(w.globe.warmth, A, d) - lapse(p) * h, day = daylight(p, d); if (T > 273 + 42) return null;
  const g = grows(T, readAt(w.globe.rain, A, d) / takes(T), 0.1, true); return { wood: g.wood * day, grass: g.grass * (1 - g.wood) * day };
}
/** What the causes of a point promise, before anything is grown: how far crowns close over it, and how much of its open ground is green. */
function promised(g: Growth, face: number, x: number, y: number, sort: Sort): boolean {
  const h = g.causes.at(face, x, y); if (h.h < 2 || h.bank < 6 || h.snow > 0.4 || h.soil < 0.2 || Math.hypot(h.gx, h.gy) > 0.7) return false;
  const free = h.whole * (1 - g.claimed(face, x, y, h)), shut = free * g.steps(face, x, y, h).reduce((a, { step, share }) => a + share * closure(causeFor(step)), 0);
  return sort === 'forest' ? shut > 0.45 : sort === 'grass' ? shut < 0.25 && h.grass * (1 - g.claimed(face, x, y, h)) > 0.45 : shut > 0.1 || h.grass > 0.2;
}
/** What stands within some 20 m of a point of the lattice. */
function stands(g: Growth, face: number, x: number, y: number): Record<Sort, number> {
  const h = g.causes.at(face, x, y); if (h.h < 2 || h.bank < 6) return { forest: 0, trees: 0, bushes: 0, grass: 0 };
  const all = g.stand(face).in(x - 20, y - 20, x + 20, y + 20), tall = all.filter(s => !s.bush && s.age > 0.3).length, low = all.filter(s => s.bush).length;
  let light = 0; for (let k = 0; k < 9; k++) light += g.light(face, x + 12 * (k % 3 - 1), y + 12 * (Math.floor(k / 3) - 1)) / 9;
  return { forest: tall >= 12 && light < 0.6 ? 1 : 0, trees: tall ? 1 : 0, bushes: low >= 3 ? 1 : 0, grass: light > 0.6 && g.carpet(face, x, y, light, 0.3).cover * (1 - g.claimed(face, x, y, h)) > 0.5 ? 1 : 0 };
}
/** Degrees on the ground's own axes, as a landing takes them. */
export interface Found { lat: number; lon: number }
export function findGround(w: Living, sort: Sort): Found | null {
  if (!mayGrow(w.planet).includes(sort)) return null;
  const all: { d: V3; k: number }[] = [], s = w.planet.seed + 77;
  for (let i = 0; i < TRIED; i++) { const z = 1 - 2 * (i + 0.5) / TRIED, r = Math.sqrt(1 - z * z), a = 2.399963229728653 * i, d: V3 = [r * Math.cos(a), r * Math.sin(a), z], m = mapped(w, d); if (!m) continue; const k = sort === 'grass' ? m.grass : sort === 'forest' ? m.wood : Math.max(m.wood, 0.7 * m.grass); if (k > 0.15) all.push({ d, k: k + 0.15 * noise(d[0] * 3, d[1] * 3, d[2] * 3, s) }); }
  all.sort((a, b) => b.k - a.k || a.d[2] - b.d[2]);
  // Not ten times the same valley.
  const some: V3[] = []; for (const { d } of all) { if (some.every(e => e[0] * d[0] + e[1] * d[1] + e[2] * d[2] < 0.985)) some.push(d); if (some.length === ASKED) break; }
  const g = growthOf(w); let looked = 0;
  for (const d of some) {
    const f = faceOf([...d]), [x, y] = g.causes.onFace(f.face, f.u, f.v);
    if (!promised(g, f.face, x, y, sort)) continue;
    // The landing looks for its spot within a kilometre: a wood must go on for as long, mostly.
    if ((sort === 'forest' || sort === 'grass') && [[600, 0], [-600, 0], [0, 600], [0, -600]].filter(([a, b]) => promised(g, f.face, x + a!, y + b!, sort)).length < 3) continue;
    if (!stands(g, f.face, x, y)[sort]) { if (++looked === LOOKED) break; continue; }
    return { lat: Math.asin(d[2]) * 180 / Math.PI, lon: Math.atan2(d[1], d[0]) * 180 / Math.PI };
  }
  return null;
}
