/** The bed of the living reefs, point by point, by their maker's own rules (old/zone.ts): what lies round and a little under the sheet that he laid near the eye. */
import { BASE, PIG, type Spec, times } from '../fauna/reef/stuff.ts';
import { BANK, G, KELP } from './old/scenes.ts';
import { Ground, cloth, cover } from './old/zone.ts';
import type { ReefId } from './places';

type V3 = [number, number, number];
/** The bed of his vents, as `vent-colony` of scenes.ts has it. */
const VENTS = new Ground({ seed: 9, line: [[-60, -2200], [60, -2200.1]], swell: { H: 0, T: 8, to: 0, bed: 2200 }, kd: 0.05, spurs: 1e6, rough: 0.55, wander: 0, sandy: -3 });
const grounds: Record<ReefId, () => Ground> = { 'reef-garden': () => G, 'reef-kelp': () => new Ground(KELP), 'reef-grass': () => new Ground(BANK), 'reef-vents': () => VENTS, 'reef-drift': () => VENTS }, made = new Map<ReefId, Ground>();
const of = (id: ReefId): Ground => { let g = made.get(id); if (!g) made.set(id, g = grounds[id]()); return g; };
const three = (s: Spec): V3 => [610, 550, 465].map(l => { const x = (l - 400) / 20, i = Math.floor(x), f = x - i; return s[i]! * (1 - f) + s[i + 1]! * f; }) as V3;
/** Base and two pigments of his paints, by the numbers of `cloth`: sand, turf, pink crust, brown, rose, sponge and green crust. */
const row = (b: Spec, p: Spec, q: Spec): readonly [V3, V3, V3] => [three(b), three(p), three(q)];
const PAINT = [row(BASE.sand, PIG.brown, PIG.brownish), row(BASE.rock, times(PIG.brown, 0.36), times(PIG.green, 0.22)), row(BASE.skeleton, PIG.pinkcrust, times(PIG.brown, 0.4)), row(BASE.skeleton, PIG.algae, PIG.none), row(BASE.skeleton, PIG.algae, PIG.rose), row(BASE.tissue, PIG.scarlet, PIG.black), row(BASE.skeleton, PIG.algae, PIG.yellow), row(BASE.basalt, PIG.orange, PIG.none), row(BASE.white, PIG.orange, PIG.none)];
/** Ground under corals and under weed as his map of the whole reef has it (`chart`). */
const CORAL = three(BASE.skeleton).map((v, i) => v * Math.exp(-0.8 * three(PIG.algae)[i]!)), WEED = three(BASE.rock).map((v, i) => v * Math.exp(-0.42 * three(PIG.brown)[i]! - 0.16 * three(PIG.green)[i]!));

/** How far under his sheet it lies, m, so that the two never meet. */
const UNDER = 0.12;
/** Height, m, for samples `fp` wide. His sheet leans: the point over x is looked for in two steps. */
export function reefHigh(id: ReefId, x: number, y: number, fp: number): number {
  // Where life drifts at 600 m the floor is out of sight.
  if (id === 'reef-drift') return -1500;
  const g = of(id), f = Math.max(fp, 0.1); let s = g.along(x), p = g.at(s, y, f).p;
  for (let i = 0; i < 2; i++) { s += x - p[0]; p = g.at(s, y, f).p; }
  return p[2] - UNDER;
}
/** Share of light it throws back; seen from afar with the coral and weed that cover it. */
export function reefTone(id: ReefId, x: number, y: number, z: number, gx: number, gy: number, fp: number): V3 {
  if (id === 'reef-drift') return [0.06, 0.06, 0.07];
  const g = of(id), l = Math.hypot(gx, gy, 1), n: V3 = [-gx / l, -gy / l, 1 / l], a = g.at(g.along(x), y, Math.max(fp, 0.1)), [k, [d1, d2]] = cloth(g, [x, y, z], n, a.sand, a.x, 0), [b, p, q] = PAINT[k] ?? PAINT[1]!;
  const bare = b.map((v, i) => v * Math.exp(-d1 * p[i]! - d2 * q[i]!)), far = Math.max(0, Math.min(1, (fp - 0.3) / 0.7)); if (!far || id === 'reef-vents') return bare as V3;
  const [c, w] = cover(g.spot(g.along(x), y)); return bare.map((v, i) => v * (1 - far * (c + w)) + far * (c * CORAL[i]! + w * WEED[i]!)) as V3;
}
