/**
 * Fruit bodies of fungi with the wood floor and the trees about them, each scene whole as its old maker built it (src/makers/flora/fungi). Nothing is chosen or placed here.
 */
import { type Item, type PieceGroup, kind } from '../../engine/kind';
import { madeCell } from '../../engine/made-land';
import type { V3 } from '../../core/matter-types';
import { oldWgsl } from '../../makers/craft/laid/dress';
import { FUNGI_IDS, FUNGI_MAKER, type FungiCopy, type FungiId, type FungiPart, fungiMesh, fungiThings } from '../../makers/flora/fungi';
import wgsl from './fungi.wgsl?raw';

/** `reachMm`: from the middle of the part to its farthest corner; `grow`: size of its largest copy. */
export interface Lot extends FungiPart { scene: FungiId; part: number; spanM: number; grow: number }
const isFungi = (m: string | undefined): m is FungiId => (FUNGI_IDS as readonly (string | undefined)[]).includes(m);
/** Copies that are chosen and left out together. */
const RUN = 40;
const size = (m: readonly number[]) => Math.max(Math.hypot(m[0]!, m[4]!, m[8]!), Math.hypot(m[1]!, m[5]!, m[9]!), Math.hypot(m[2]!, m[6]!, m[10]!));
const on = (m: readonly number[], p: V3): V3 => [0, 4, 8].map(r => m[r]! * p[0] + m[r + 1]! * p[1] + m[r + 2]! * p[2] + m[r + 3]!) as unknown as V3;
function runs(all: readonly FungiCopy[]): (readonly FungiCopy[])[] {
  if (all.length <= RUN) return [all];
  const wide = [3, 7, 11].map(i => { let a = Infinity, b = -Infinity; for (const c of all) { a = Math.min(a, c.m[i]!); b = Math.max(b, c.m[i]!); } return b - a; }), i = 3 + 4 * wide.indexOf(Math.max(...wide)), order = [...all].sort((p, q) => p.m[i]! - q.m[i]!), half = all.length >> 1;
  return [...runs(order.slice(0, half)), ...runs(order.slice(half))];
}
/** Every part of a scene with its copies. `at`: from the scene's axes, m, to the item's. */
export function* lots(scene: FungiId, place: Item<Lot>['place'], at: (p: V3) => V3): Iterable<Item<Lot, FungiCopy>> {
  const { parts, copies } = fungiThings(scene), of = new Map<number, (readonly FungiCopy[])[]>(), by = new Map<number, FungiCopy[]>();
  for (const c of copies) { const p = at([c.m[3]! / 1000, c.m[7]! / 1000, c.m[11]! / 1000]), m = c.m.map((x, i) => i % 4 === 3 ? p[i >> 2]! : x / 1000), one = { ...c, m }; (by.get(c.mesh) ?? by.set(c.mesh, []).get(c.mesh)!).push(one); }
  for (const [mesh, l] of by) of.set(mesh, runs(l));
  for (const [n, q] of parts.entries()) {
    const l = of.get(q.mesh)!, r = Math.hypot(...q.half), groups = l.map((g): PieceGroup => {
      const mids = g.map(c => on(c.m, q.mid)), mid = [0, 1, 2].map(k => { const v = mids.map(p => p[k]!); return (Math.min(...v) + Math.max(...v)) / 2; }) as unknown as V3;
      return { count: g.length, at: mid, reachM: Math.max(...g.map((c, i) => 1.01 * r * size(c.m) + Math.hypot(mids[i]![0] - mid[0], mids[i]![1] - mid[1], mids[i]![2] - mid[2]))) };
    });
    yield { n, place, data: { ...q, scene, part: n, spanM: Math.max(...groups.map(g => Math.hypot(...g.at) + g.reachM)), grow: Math.max(...l.flat().map(c => size(c.m))) }, pieces: l.flat(), groups };
  }
}
interface Key { scene: FungiId; part: number }
const keys = new Map<string, Key>(), keyOf = (l: Lot): Key => { const k = `${l.scene},${l.part}`; let v = keys.get(k); if (!v) keys.set(k, v = { scene: l.scene, part: l.part }); return v; };

export const fungi = kind({
  id: 'fungi',
  under: ['body'],
  alone: true,
  wanted: s => s.spheres.some(x => isFungi(x.land?.place?.maker)) ? {} : null,
  place: {
    layers: [{ cellM: 128, reachM: 400 }],
    *items(ctx, cell) {
      const place = ctx.body?.land?.place, made = ctx.body && madeCell(ctx.body, cell);
      // The whole scene belongs to the cell that its middle lies in.
      if (made && isFungi(place?.maker) && made.uv(made.there(0, 0, 0))) yield* lots(place.maker, { frame: cell.frame, offset: [...made.origin], turn: made.turn }, p => made.own(made.there(...p)));
    },
  },
  reachM: i => i.data.spanM,
  levels: [
    // A ball as large as the part, until the first mesh is made.
    { error: (l: Lot) => ({ lengthM: 0.5 * l.grow * Math.max(...l.half), light: 0.2 }), corners: 60, bytes: () => 0 },
    ...[0, 1, 2, 3].map(q => ({ error: (l: Lot) => ({ lengthM: q < 3 ? l.grow * l.offMm[q]! : 1e-5 * l.grow, light: 0.01 }), needs: { job: `made${q}` }, bytes: (l: Lot) => q < 3 ? 1e5 * 4 ** q : 36 * l.triangles })),
  ],
  row: { fixed: { mid: 'vec3f', half: 'vec3f', sent: 'vec3f' } },
  fixed: (l: Lot) => ({ mid: l.mid, half: l.half, sent: l.sent }),
  piece: { row: { fixed: { a: 'vec4f', b: 'vec4f', c: 'vec4f', tint: 'f32', lamp: 'f32', open: 'f32' } }, values: (c: FungiCopy) => ({ a: c.m.slice(0, 4), b: c.m.slice(4, 8), c: c.m.slice(8, 12), tint: c.tint, lamp: c.lamp, open: c.open }) },
  // The first question in a worker builds the whole scene.
  jobs: Object.fromEntries([0, 1, 2, 3].map(q => [`made${q}`, { estimateMs: 20000, alone: () => 'fungi', keep: `${FUNGI_MAKER}|${q}`, of: keyOf, run: (k: Key) => fungiMesh(k.scene, k.part, q) }])),
  // Full sun on a card that faces it, in the old maker's units: lux.
  gpu: { wgsl: `${oldWgsl}\nconst FUNGI_MAT = 29u;\nconst FUNGI_SUN = 1e5;\n${wgsl}` },
});
