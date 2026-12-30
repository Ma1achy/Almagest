// source: cloud/settlements d2f53bc62 settlements/builder.ts
import { lotRoll as rnd } from '../../settlements/town/variation';
import { type Scene, type Vector3, UNIT } from '../ground/kit.ts';
import { type Kind, church, houseOf, raise } from '../architecture/buildings/kinds.ts';
import { SETTLEMENT } from '../architecture/buildings/practice';
import { Hands } from '../architecture/buildings/solid.ts';
import type { Plot as Theirs } from '../buildings/plot.ts';
import type { Region } from './land/index.ts';
import { sat, smooth } from './land/index.ts';
import type { Lot } from './towns.ts';
import { block } from './plan.ts';
import { type Point2, area } from './land/geo.ts';
export const craft = (year: number): number =>
  0.36 + 0.10 * smooth(1300, 1550, year) + 0.18 * smooth(1550, 1760, year)
  + 0.18 * smooth(1760, 1860, year) + 0.18 * smooth(1880, 1960, year);
export function theirs(
  l: Lot, R: Region, year: number, habit: number, ground: (x: number, y: number) => number,
): { plot: Theirs; o: Point2; u: Point2; z: number } {
  const f = l.front[0] ?? 0, n = l.ring.length, a = l.ring[f]!, b = l.ring[(f + 1) % n]!;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u: Point2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  const loc = (p: Point2): Point2 => [(p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], -(p[0] - a[0]) * u[1] + (p[1] - a[1]) * u[0]];
  const outline = Array.from({ length: n }, (_, i) => loc(l.ring[(f + i) % n]!));
  const B = block(l)[0], corners = B ?? l.ring;
  const z = corners.reduce((s, p) => s + ground(...p), 0) / corners.length + 0.05;
  const C = R.set.climate, k = R.rock(...l.c), y = l.year, rail = smooth(1790, 1850, y);
  const g = (x: number, q: number) => ground(a[0] + u[0] * x - u[1] * q, a[1] + u[1] * x + u[0] * q) - z;
  return {
    o: a, u, z,
    plot: {
      seed: l.id, outline, at: [a[0], a[1], z], ground: g,
      access: l.front.map((e, i) => ({ edge: (e - f + n) % n, width: 5, kind: i ? 'lane' as const : 'street' as const })),
      party: l.closed ? [1, n - 1] : l.plan === 'semi' ? [l.id % 2 ? n - 1 : 1] : [],
      use: l.use === 'home-farm' ? 'farm' : 'dwelling', people: Math.max(2, l.bodies),
      built: Math.min(y, year - 1), now: year, wealth: l.wealth,
      land: sat((l.price - 1) / 12) * 2 + (l.closed ? 0.6 : 0.15) + (l.storeys >= 3 ? 0.9 : 0),
      craft: craft(y),
      climate: { warm: C.warm, cold: C.cold, rain: C.rain, snow: C.snow / 100, gale: C.wind[0] * 1.6, from: C.wind[1] * Math.PI / 180, sun: 0.4, lat: C.latitude },
      stores: {
        rubble: 0.32 + 0.6 * Math.max(k.lime, k.hard), ashlar: 0.1 + 0.4 * k.lime,
        clay: sat(0.2 + 0.4 * k.clay + 0.7 * rail),
        timber: C.rain < 0.4 ? 0.05 : 0.8 - 0.35 * smooth(1400, 1700, y) - 0.2 * rail,
        reed: C.rain < 0.4 ? 0.05 : 0.7 - 0.45 * smooth(1500, 1750, y) - 0.2 * rail,
        slate: 0.05 + 0.5 * k.hard + 0.95 * rail * (l.plan === 'semi' ? 0.2 : 1),
        lime: 0.35 + 0.3 * k.lime, iron: 0.1 + 0.6 * rail, steel: 0,
        glass: 0.05 + 0.5 * smooth(1500, 1720, y) + 0.4 * rail,
      },
      soilBearing: 150, habit, neglect: 0,
    },
  };
}
export const can = (l: Lot): boolean =>
  (l.plan === 'row' || l.plan === 'terrace' || l.plan === 'semi' || l.plan === 'villa')
  && (l.use.startsWith('home') || l.use === 'trade-inn' || l.use === 'work-smith' || l.use === 'sacred-small');
function base(H: Hands, K: Kind, low: (x: number, y: number) => number): void {
  for (const W of K.wings) {
    if (W.foot === 0) continue;
    const a = W.turn ?? 0, c = Math.cos(a), s = Math.sin(a);
    const P = (u: number, v: number): [number, number] => [W.at[0] + c * u - s * v, W.at[1] + s * u + c * v];
    const e = 0.04, C = [P(-e, -e), P(W.w + e, -e), P(W.w + e, W.d + e), P(-e, W.d + e)];
    const z = Math.min(...C.map(p => low(...p)), low(...P(W.w / 2, W.d / 2))) - 0.5, top = W.base + 0.06;
    if (top - z < 0.7) continue;
    const m = H.mat('rubble');
    for (let i = 0; i < 4; i++) {
      const p = C[i]!, q = C[(i + 1) % 4]!, L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const n: Vector3 = [(q[1] - p[1]) / L, -(q[0] - p[0]) / L, 0];
      const v = (x: [number, number], h: number, u: number): number => H.M.vert([x[0], x[1], h], n, u, h, [1, 1, 1]);
      const i0 = v(p, z, 0), i1 = v(q, z, L), i2 = v(q, top, L), i3 = v(p, top, 0);
      H.M.tri(i0, i1, i2, m); H.M.tri(i0, i2, i3, m);
    }
  }
}
export interface Built { smoke: Vector3[]; tris: number }
export function put(
  sc: Scene, l: Lot, R: Region, year: number, habit: number,
  ground: (x: number, y: number) => number, px: (p: Vector3) => number,
): Built {
  const t = theirs(l, R, year, habit, ground);
  let K: Kind, at: Point2 = [0, 0];
  if (l.use === 'sacred-small') {
    const W = t.plot.outline, w = Math.max(...W.map(p => p[0])), d = Math.max(...W.map(p => p[1]));
    K = church(l.id, {
      bays: 3 + l.id % 2, bay: 3.8, w: 6.2, h: 5.6, aisle: l.id % 3 ? 0 : 2.6,
      arms: false, tower: 4.6, spire: l.id % 3 === 0 ? 12 : 0, wall: 'rubble', cover: 'stoneslate',
    });
    at = [Math.max(1, (w - K.w) / 2), Math.max(3, (d - K.d) / 2)];
  } else {
    K = houseOf('house', t.plot, 0.7, SETTLEMENT);
    const D = Math.max(...t.plot.outline.map(p => p[1]));
    at = [0, l.closed ? 0 : l.plan === 'row' ? Math.min(D * 0.15, 0.5 + 5 * rnd(l.id, 3) ** 2) : l.plan === 'villa' ? 7 : l.plan === 'semi' ? 5.5 : 0.4];
  }
  const w = (p: Vector3): Vector3 => [
    t.o[0] + t.u[0] * (p[0] + at[0]) - t.u[1] * (p[1] + at[1]),
    t.o[1] + t.u[1] * (p[0] + at[0]) + t.u[0] * (p[1] + at[1]),
    t.z + p[2],
  ];
  const H = new Hands(sc, l.id, p => px(w(p)), SETTLEMENT), c = w([0, 0, 0]);
  const q = raise(H, K, { years: Math.min(260, year - l.year + 8), ground: (x, y) => { const p = w([x, y, 0]); return ground(p[0], p[1]) - t.z; } });
  base(H, K, (x, y) => { const p = w([x, y, 0]); return ground(p[0], p[1]) - t.z; });
  sc.put(sc.single(H.M), [t.u[0], -t.u[1], 0, c[0], t.u[1], t.u[0], 0, c[1], 0, 0, 1, c[2]]);
  return { smoke: q.smoke.map(w), tris: H.M.nt };
}
export { UNIT, area };
