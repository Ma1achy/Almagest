/**
 * What stands across the water of the mountain lake of cloud/photo-real: its firs and spruces, the low scrub between them, boulders and washed-up trunks along the shore. Where each stands, its size, its lean and its
 * colour are the old maker's own numbers (src/ground/valley/src/lake.rs `shore`). A tree is its maker's own boughs, each as one hanging sheet with the area of its twigs; farther off fewer and wider ones stand for all.
 */
import { kind, type Item, type Made, type PieceGroup } from '../../engine/kind';
import { madeCell } from '../../engine/made-land';
import { LEAF_M, substance } from '../../engine/matter/substances';
import type { V3 } from '../../engine/matter/types';
import { SHORE_ROW, VALLEY_MAKER, shoreForms, shoreRows } from '../../ground/core';
import wgsl from './shore.wgsl?raw';

/** As lake.rs counts them. */
export const WHAT = ['tree', 'scrub', 'boulder', 'trunk'] as const;
export interface Stand { what: number; form: number; at: V3; turn: number; wide: number; tall: number; lean: V3; sent: V3; own: number }
/** All of one sort in a square of ground. `leaves`: boughs; else stone and wood. */
export interface Lot { leaves: boolean; tallM: number; reachM: number }

let known: Map<string, Stand[]> | undefined;
/** Side of the squares in which they are looked up, m. */
const SQUARE = 100;
export function stands(): ReadonlyMap<string, readonly Stand[]> {
  if (known) return known;
  const v = shoreRows(), by = new Map<string, Stand[]>();
  for (let o = 0; o < v.length; o += SHORE_ROW) {
    const n = (i: number) => v[o + i]!, s: Stand = { what: n(0), form: n(1), at: [n(2), n(3), n(4)], turn: n(5), wide: n(6), tall: n(7), lean: [n(8), n(9), n(10)], sent: [n(11), n(12), n(13)], own: n(14) }, k = `${Math.floor(s.at[0] / SQUARE)},${Math.floor(s.at[1] / SQUARE)}`, l = by.get(k);
    if (l) l.push(s); else by.set(k, [s]);
  }
  return known = by;
}
/** Those in a square this wide choose their level together, m. */
const RUN = 60;
export function lot(n: number, place: Item<Lot>['place'], all: readonly Stand[]): Item<Lot, Stand> {
  const runs = new Map<string, Stand[]>(), groups: PieceGroup[] = [], list: Stand[] = [], reach = (s: Stand) => 1.3 * Math.max(s.tall, s.wide);
  for (const s of all) { const k = `${Math.floor(s.at[0] / RUN)},${Math.floor(s.at[1] / RUN)}`, l = runs.get(k); if (l) l.push(s); else runs.set(k, [s]); }
  for (const l of runs.values()) {
    const at = [0, 1, 2].map(i => { const v = l.map(s => s.at[i]!); return (Math.min(...v) + Math.max(...v)) / 2; }) as unknown as V3;
    groups.push({ count: l.length, at, reachM: Math.max(...l.map(s => reach(s) + Math.hypot(...s.at.map((x, i) => x - at[i]!)))) }); list.push(...l);
  }
  const tallM = Math.max(...list.map(s => s.what === 3 ? 2 * s.wide : s.tall));
  return { n, place, data: { leaves: list[0]!.what < 2, tallM, reachM: Math.max(...list.map(s => Math.hypot(...s.at) + reach(s))) }, pieces: list, groups };
}

/** Boughs drawn at each level; before them the leader. Boulders and trunks are eight faces. */
export const BOUGHS = [0, 20, 40, 224] as const, LEADER = 3, BODY = 24;
/** Off by these shares of the tallest one's height: where a bough of the level is some ten pixels long. */
const OFF = [0.1, 0.028, 0.011, 0.004] as const, CELL = 240, SEEN = 4200;
const FORMS = {}, library = (): Made => ({ index: Uint32Array.from({ length: LEADER + 6 * BOUGHS[3] }, (_, i) => i), words: shoreForms() });
export const shoreWood = kind({
  id: 'shore-wood',
  under: ['body'],
  wanted: s => s.spheres.some(x => x.land?.place?.maker === 'mountain lake') ? {} : null,
  place: {
    layers: [{ cellM: CELL, reachM: SEEN }],
    *items(ctx, cell) {
      if (ctx.body?.land?.place?.maker !== 'mountain lake') return;
      const made = madeCell(ctx.body, cell); if (!made) return;
      const all = stands(), [x0, y0, x1, y1] = made.box.map(x => Math.floor(x / SQUARE)) as unknown as [number, number, number, number], sorts: Stand[][] = [[], [], []];
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) for (const s of all.get(`${i},${j}`) ?? []) { const p = made.there(...s.at); if (made.uv(p)) sorts[Math.min(s.what, 2)]!.push({ ...s, at: made.own(p) }); }
      for (const [n, list] of sorts.entries()) if (list.length) yield lot(n, { frame: cell.frame, offset: [...made.origin], turn: made.turn }, list);
    },
  },
  reachM: i => i.data.reachM,
  levels: OFF.map((share, l) => ({ error: (t: Lot) => ({ lengthM: share * t.tallM, light: 0.01 }), bytes: () => l ? 2.1e5 : 0, corners: l ? LEADER + 6 * BOUGHS[l]! : BODY, ...l ? { needs: { job: 'forms' } } : {} })),
  row: { fixed: { leaves: 'u32' } },
  fixed: (t: Lot) => ({ leaves: Number(t.leaves) }),
  piece: { row: { fixed: { at: 'vec3f', turn: 'f32', lean: 'vec3f', wide: 'f32', sent: 'vec3f', tall: 'f32', what: 'u32', own: 'f32' } }, values: (s: Stand) => ({ at: s.at, turn: s.turn, lean: s.lean, wide: s.wide, sent: s.sent, tall: s.tall, what: s.what | s.form << 8, own: s.own }) },
  jobs: { forms: { estimateMs: 20, keep: `${VALLEY_MAKER}|shore`, of: () => FORMS, run: library } },
  gpu: { wgsl: `const SHORE_SOLID = vec4u(${[1, 2, 3].map(k => `${substance(`maker colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);
const SHORE_LEAF = vec4u(${[1, 2, 3].map(k => `${substance(`maker dry leaf colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);
const SHORE_BOUGHS = vec4u(${BOUGHS.map(x => `${x}u`).join(', ')});
const SHORE_THICK = ${LEAF_M};
${wgsl}` },
});
