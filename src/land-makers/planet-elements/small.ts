/** Ours: the ground of a body whose shape follows from its causes (photometric/body/land/small.ts), by the makers beside this file: their minerals, craters and stones, on that shape. */
import type { V3 } from '../planet-surfaces/core.ts';
import { exposure } from './ground/craters.ts';
import { F, FIELDS, type World } from './ground/worlds.ts';
import type { Geo } from './skin.ts';
import { GEO, S, comp, rubble } from './worlds.ts';
import { formOf, reach, type SmallBody } from '../../photometric/body/land/small';
import { faceOf, direction } from '../../photometric/body/land/cube';
import { draw } from '../../core/chain';

/** Of what it is, by the old classes: stony, dark clay, metal, basalt, white enstatite, red organics, olivine; and ice under its own dust, of a small moon in the cold. */
export type Stuff = 'S' | 'C' | 'X' | 'V' | 'E' | 'D' | 'A' | 'I';
export interface SmallKind { small: SmallBody; stuff: Stuff }
/**
 * Near its star a belt is dry and stony, farther out dark and full of clay, and beyond the ice line dark and red with organics; now and then a splinter of a broken world: its iron core, its olivine
 * mantle or its basalt crust. `kelvin`: how warm it is there. The shares are ours, after how the classes lie in our own belt. `dark`: known to be of a dark kind, as caught moons are.
 */
export function stuffOf(o: SmallBody, kelvin: number, dark = false): Stuff {
  const a = draw(o.seed, 'small.stuff'), rare = draw(o.seed, 'small.rare');
  if (o.icy && o.from === 'moon') return 'I';
  if (o.icy || o.from === 'comet' || o.from === 'cold' || kelvin < 125) return 'D';
  if (dark) return 'C';
  if (rare < .09) return rare < .05 ? 'X' : rare < .07 ? 'V' : rare < .08 ? 'A' : 'E';
  return a < 1 / (1 + Math.exp((kelvin - 172) / 9)) ? 'C' : 'S';
}
/** Old ice that small hits have ground to frost, with some tar in it; clean ice where it is fresh. */
const ICE = rubble([comp('frost and dust', { waterIce: .955, tholin: .02, tar: .025 }, S(90, 0, 0, 0)), comp('clean ice', { waterIce: .992, tholin: .008 }, S(300, 0, 0, 0))], 1e-3, [.7, .03, .08]);
const N = 64;
const kept = new Map<string, World>();
export function smallWorld({ small: o, stuff }: SmallKind): World {
  const key = JSON.stringify([o, stuff]), had = kept.get(key); if (had) return had;
  const base = stuff === 'I' ? { ...GEO['asteroid-D']!, geo: ICE as never } : GEO[`asteroid-${stuff}`]!, f = formOf(o), R = o.radiusM, W = N + 1, t = new Float64Array(6 * W * W); let low = Infinity, high = 0;
  for (let face = 0, k = 0; face < 6; face++) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++, k++) { const r = t[k] = R * reach(f, direction(face, 2 * i / N - 1, 2 * j / N - 1)); low = Math.min(low, r); high = Math.max(high, r); }
  // The maker's axes are right-handed, the ground's are not (made.ts onOld).
  const here = (d: V3): V3 => [d[0], -d[1], d[2]], far = (d: V3) => { const { face, u, v } = faceOf(here(d)), x = (u + 1) / 2 * N, y = (v + 1) / 2 * N, i = Math.min(Math.floor(x), N - 1), j = Math.min(Math.floor(y), N - 1), s = x - i, q = y - j, k = (face * W + j) * W + i; return (t[k]! * (1 - s) + t[k + 1]! * s) * (1 - q) + (t[k + W]! * (1 - s) + t[k + W + 1]! * s) * q; };
  const geo = { ...base.geo as unknown as Geo, macro: (_: World, d: V3, out: Float64Array, i: number) => { out.fill(0, i, i + FIELDS); out[i + F.h] = R * (reach(f, here(d)) - 1); out[i + F.relief] = 1; out[i + F.T] = 250; out[i + F.n1] = exposure(Math.min(4.1, o.ageGyr)); out[i + F.aux] = -1e9; } };
  // Room for the rims of the widest craters over the shape and their floors under it.
  const w: World = { ...base, name: f.sort, R, g: 6.6743e-11 * o.massKg / (R * R), seed: o.seed % 1e6 | 0, age: Math.min(4.1, o.ageGyr), body: undefined, far, blocks: f.blocks, geo: geo as never, bottom: Math.max(1.4 * (low - R) - .12 * R, -.95 * R), top: 1.12 * (high - R) + .06 * R };
  kept.set(key, w); if (kept.size > 40) kept.delete(kept.keys().next().value!); return w;
}
