/** A drop of pond water between two glasses, in dark field (pond.py of cloud/inner-zoom): green threads, a rolling colony, desmids, diatoms, a hunter with cilia. um. */
import { Things, type LifeId } from '../cell/life';
import { fbm, u01 } from '../noise';
import { DUST, View, type Mode, type Picture, type Window } from '../view/scope';

const { hypot, max, sin, cos, sqrt } = Math;
/** Width and height of the drop that the old picture shows, um: life was placed in this room. */
export const POND = { field: 1500, tall: 1000 } as const;
/** What a person put there: kind, place, turn, size, depth. */
const PUT: readonly (readonly [LifeId, number, number, number, number, number])[] = [['thread', -120, 330, 0.16, 30, 3], ['thread', 420, -390, -0.55, 26, -6], ['thread', -500, 300, 1.05, 22, 12], ['colony', -430, -60, 0, 235, 0], ['ciliate', 170, 40, 0.5, 205, 0], ['desmid', -110, -210, 0.7, 230, 0], ['desmid', 470, 210, 2.5, 175, 0], ['plate', 60, 235, 0.3, 84, 0], ['plate', 610, -40, 1.3, 62, -4], ['beads', -330, 230, 0.9, 5.2, 0], ['beads', 330, -170, 2, 4.8, 4], ['pennate', -640, 260, 1.1, 115, 0], ['pennate', 290, 300, 0.2, 86, 2], ['pennate', -270, -330, 2.2, 98, -3], ['pennate', 40, -90, 2.6, 60, 1], ['centric', -610, -330, 0, 74, 0], ['ciliate', -560, 90, 2.1, 90, -12], ['ciliate', 590, 380, 3.6, 110, 14], ['armoured', 210, -290, 1, 40, 0], ['armoured', -190, 90, 4, 36, 6]];
/** Waste: crumbs of leaf and mud, clumps of the dead. */
export function dirt(v: View, seed: number, n: number, lo: number, hi: number, room: { field: number; tall: number } = POND): void {
  for (let i = 0; i < n; i++) {
    const x = (u01(seed, i, 1) - 0.5) * room.field, y = (u01(seed, i, 2) - 0.5) * room.tall, R = lo + (hi - lo) * u01(seed, i, 3) ** 4, w = v.at(x, y, 0, R * 1.5, (u01(seed, i, 4) - 0.5) * 40);
    if (w) v.each(w, (X, Y, o) => { const q = hypot(X, Y) / R; if (q < 2) v.add(w.k, o, 0.06, max(1 - (q + 0.35 * fbm(X / R * 1.6, Y / R * 1.6, seed + i, 3)), 0) * R * 0.8, DUST, 0.10); });
  }
}
/** One of a picture's living things, as `Things.put` takes it. */
export type Dweller = readonly [kind: LifeId, x: number, y: number, a: number, size: number | null, z: number, k: number];
/** Those that swim: they are not in the pages but drawn over them, moment by moment (swarm.ts). */
export const swims = (k: LifeId): k is 'whip' | 'rod' => k === 'whip' || k === 'rod';
/** All that lives in the drop, in the old program's order: what was put, and the many that drift. */
export function pondLife(): { put: Dweller[]; many: Dweller[] } {
  const some = ['pennate', 'whip', 'whip', 'pennate', 'armoured'] as const, put: Dweller[] = PUT.map(([k, x, y, a, s, z], i) => [k, x, y, a, s, z, i + 1]), many: Dweller[] = [];
  // Life gathers where there is something to eat.
  ([[-250, 330, 34], [480, -300, 30], [330, 260, 16], [-600, -210, 18]] as const).forEach(([cx, cy, n], c) => { for (let i = 0; i < n; i++) { const a = 6.28 * u01(8, c, i, 1), r = 95 * sqrt(u01(8, c, i, 2)), m = i % 5; put.push([some[m]!, cx + r * cos(a), cy + r * sin(a), 6.28 * u01(8, c, i, 3), m === 0 || m === 3 ? 30 + 45 * u01(8, c, i, 4) : m === 4 ? 22 + 12 * u01(8, c, i, 4) : null, (u01(8, c, i, 5) - 0.5) * 26, 40 + 50 * c + i]); } });
  for (let i = 0; i < 130; i++) many.push(['whip', (u01(6, i, 1) - 0.5) * POND.field, (u01(6, i, 2) - 0.5) * POND.tall, 6.28 * u01(6, i, 3), null, (u01(6, i, 4) - 0.5) * 44, 100 + i]);
  for (let i = 0; i < 2600; i++) many.push(['rod', (u01(7, i, 1) - 0.5) * POND.field, (u01(7, i, 2) - 0.5) * POND.tall, 6.28 * u01(7, i, 3), null, (u01(7, i, 4) - 0.5) * 44, 400 + i]);
  return { put, many };
}
/** The optics of the drop's picture. */
export const POND_VIEW = { na: 0.65, planes: 7, deep: 22, seed: 5, gain: 1.6, lift: 0.8 } as const;
/** `still`: without those that swim. */
export function pond(p: Window, mode: Mode = 'dark', still = false): Picture {
  const V = POND_VIEW, v = new View(p, V.na, V.planes, V.deep), th = new Things(v, V.seed), { put, many } = pondLife(), lay = (l: readonly Dweller[]) => { for (const d of l) if (!still || !swims(d[0])) th.put(...d); };
  lay(put);
  for (const [x, y, R] of [[-250, 335, 90], [470, -305, 110], [340, 262, 46], [-610, -215, 60]] as const) {
    const w = v.at(x, y, 0, R * 1.7, 4);
    if (w) v.each(w, (X, Y, o) => { const q = hypot(X, Y) / R + 0.55 * fbm(X / R * 2.2, Y / R * 2.2, R, 5); if (q < 1) v.add(w.k, o, 0.03, (1 - q) * R * 0.16 * (1 + 0.8 * fbm(X / 7, Y / 7, 77, 4)), DUST, 0.05); });
  }
  lay(many);
  dirt(v, 9, 420, 1, 16);
  const out = v.picture(mode, 500, V.gain);
  // The old program lifted the dark picture a little before it was kept.
  if (mode === 'dark') out.a.forEach((x, i) => { out.a[i] = x ** V.lift; });
  return out;
}
