/** What stands on a floating piece: its wood by the one maker of woods (flora/sites/wood.ts), each foot on the rock as it is, by alien-lands/isle.ts `settle`. */
import type { Mist } from '../../engine/surface/mist';
import { HOLM_TREES } from '../../flora/trees/invent';
import { wood, type Stem } from '../../flora/sites/wood';
import { Rand, TAU, type V3, clamp, mix, unit } from '../../flora/kit';
import { body, frameOf, site, supply, type Isle, type World } from './isles';

/** `at`: its foot on the axes of the land under the pieces, m. Trees stand upright there, not square to a tilted piece. */
export interface Rooted { at: V3; stem: Stem }
/** The giant is of the great forest below, not of the pieces. */
const KINDS = Object.keys(HOLM_TREES).filter(k => k !== 'holm-giant');
const made = new Map<string, readonly Rooted[]>();
/** Every tree of a piece. */
export function treesOn(w: World, i: Isle): readonly Rooted[] {
  const key = JSON.stringify([w, i]), had = made.get(key);
  if (had) return had;
  const B = body(i), G = site(w, i, B), to = frameOf(i).to, e = 1.4 * i.R, out: Rooted[] = [];
  for (const s of wood(G, -e, -e, e, e, { trees: KINDS })) {
    if (G.edge(s.x, s.y) > 0.985) continue;
    const z = G.real(s.x, s.y);
    // Where blocks have fallen out of the edge there is nothing to stand on.
    if (z < s.z - 3) continue;
    s.z = z;
    out.push({ at: to([s.x, s.y, z - 0.05]), stem: s });
  }
  if (made.size > 40) made.clear();
  made.set(key, out);
  return out;
}
/** Water that leaves a piece at the lowest places of its rim (alien-lands/isle.ts `springs`). `storm`: 0 to 1, as after rain. */
export function fallsOf(w: World, i: Isle, wind: readonly [number, number], storm = 0.35): Mist[] {
  const B = body(i), fr = frameOf(i), res: Mist[] = [], wat = supply(w, i), n = i.R > 200 ? 5 : i.R > 60 ? 3 : i.R > 22 ? 1 : 0, used: number[] = [];
  const low = Array.from({ length: 64 }, (_, k) => { const g = TAU * k / 64, r = B.rim(g) * 0.9; return { g, z: B.top(r * Math.cos(g), r * Math.sin(g)) + (fr.m[8]! * Math.cos(g) + fr.m[9]! * Math.sin(g)) * r }; }).sort((x, y) => x.z - y.z);
  for (const o of low) {
    if (used.length >= n) break;
    if (used.some(u => Math.abs(Math.atan2(Math.sin(u - o.g), Math.cos(u - o.g))) < 0.55)) continue;
    used.push(o.g);
    const c = Math.cos(o.g), q = Math.sin(o.g), z0 = B.top(B.rim(o.g) * 0.95 * c, B.rim(o.g) * 0.95 * q) - 1.2;
    let r = B.rim(o.g) * 1.25;
    for (let u = 0; u < 90 && B.f(r * c, r * q, z0) <= 0; u++) r -= i.R * 0.006;
    const at = fr.to([(r + 0.6) * c, (r + 0.6) * q, z0 + 0.6]), Q = (wat.rain + wat.comb + storm * wat.storm) / n, half = clamp(1.6 * Q ** 0.5, 0.5, 9);
    if (Q < 0.004) continue;
    res.push({ is: 'fall', at, out: unit([fr.m[0]! * c + fr.m[1]! * q, fr.m[4]! * c + fr.m[5]! * q, 0]), half, high: Math.min(at[2] - 5, i.T * 0.8 + 700), flow: Q / (2 * half), speed: 1.2 + 0.8 * Q ** 0.3, pull: w.g, wind, seed: (i.seed % 97) + used.length * 5 });
  }
  return res;
}
/** Cloud about a piece: damp air lifted over it, thickest to windward and round its waist (alien-lands/isle.ts `clouds`). */
export function puffsOf(i: Isle, seed: number, wind: readonly [number, number], share = 1): Mist[] {
  if (i.R < 45) return [];
  const R = new Rand(i.seed * 7 + seed), n = Math.round((3 + i.R / 60) * share);
  return Array.from({ length: n }, (): Mist => {
    const a = Math.atan2(-wind[1], -wind[0]) + (R.u() + R.u() - 1) * 2.6, r = i.R * mix(0.75, 1.5, R.u()), z = i.c[2] - i.T * mix(0.02, 0.6, R.u()), s = i.R * mix(0.22, 0.55, R.u() ** 1.4);
    const at: V3 = [i.c[0] + r * Math.cos(a), i.c[1] + r * Math.sin(a), z], half: V3 = [s * mix(1.2, 2.2, R.u()), s * mix(1.2, 2.2, R.u()), s * mix(0.6, 0.95, R.u())], loss = 0.016 * mix(0.35, 1.3, R.u()) * Math.min(3, 150 / s);
    return { is: 'puff', at, half, loss, lumps: s * 0.62, seed: R.u() * 50 };
  });
}
