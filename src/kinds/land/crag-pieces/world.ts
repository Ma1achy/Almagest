// source: cloud/crags
import { KINDS } from '../../../engine/simulate/matter/kinds';
import { cragPlace } from '../../../makers/land/terrain/crags/place';
import { CRAG_MAKER, meshOf, THING, things, type CragPlace } from '../../../makers/land/terrain/crags/index';
import { facesOf } from '../../../engine/simulate/solid/geometry/bodies';
import { worldKind } from '../../../engine/run/things/kind';
import type { Item, Made, PieceGroup } from '../../../makers/shared/records/things';
import type { Vector3 } from '../../../core/physics/matter/types';
import { packNormal } from '../../../core/math/geometry/normal';
import { faceOf } from '../../../core/math/geometry/cube';
import { siteOf, TURN, there } from '../../../makers/land/planet-sites/site-place';

export interface Lot { place: CragPlace; mesh: number; leaf: boolean; low: Vector3; high: Vector3; longM: number; seenM: number; reachM: number }
export interface Copy { a: readonly number[]; b: readonly number[]; c: readonly number[] }
export const WORDS = 4;
const LOT_M = [40, 400] as const, RUN_M = [10, 80] as const, PIXEL = 5e-4;
const SHARE = [0.08, 0.3, 1] as const;

const known = new Map<string, Item<Lot, Copy>[]>();
function lots(id: CragPlace): { mid: Vector3; lot: Lot; copies: Copy[]; groups: PieceGroup[] }[] {
  const { rows } = things(id), by = new Map<string, number[]>(), long = (o: number) => Math.max(...[1, 2, 3].map(k => Math.hypot(rows[o + k]!, rows[o + k + 4]!, rows[o + k + 8]!)));
  for (let o = 0; o < rows.length; o += THING) { const big = Number(long(o) > 0.5), s = LOT_M[big]!, key = `${rows[o]} ${big} ${Math.floor(rows[o + 4]! / s)} ${Math.floor(rows[o + 8]! / s)}`, l = by.get(key); if (l) l.push(o); else by.set(key, [o]); }
  const box = new Map<number, { low: Vector3; high: Vector3; leaf: boolean }>(), boxOf = (k: number) => {
    let b = box.get(k); if (b) return b; const m = meshOf(id, k, 1), f = new Float32Array(m.corners.buffer), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], n = m.corners.length / 7;
    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) { const x = f[7 * i + a]!; low[a] = Math.min(low[a]!, x); high[a] = Math.max(high[a]!, x); }
    box.set(k, b = {
      low: [low[0]!, low[1]!, low[2]!],
      high: [high[0]!, high[1]!, high[2]!],
      leaf: m.leaf,
    });
    return b;
  };
  return [...by.values()].map(list => {
    const k = rows[list[0]!]!, b = boxOf(k), run = RUN_M[Number(long(list[0]!) > 0.5)]!, reach = (o: number) => long(o) * Math.max(Math.hypot(...b.low), Math.hypot(...b.high)) * 1.01, runs = new Map<string, number[]>();
    const axisMid = (l: number[], i: number) => {
      let lo = Infinity, hi = -Infinity;
      for (const o of l) {
        lo = Math.min(lo, rows[o + i]!);
        hi = Math.max(hi, rows[o + i]!);
      }
      return (lo + hi) / 2;
    };
    const middle = (l: number[]): Vector3 => [axisMid(l, 4), axisMid(l, 8), axisMid(l, 12)];
    const mid = middle(list);
    const from = (o: number, m: readonly number[]) => Math.hypot(rows[o + 4]! - m[0]!, rows[o + 8]! - m[1]!, rows[o + 12]! - m[2]!);
    for (const o of list) { const key = `${Math.floor(rows[o + 4]! / run)} ${Math.floor(rows[o + 8]! / run)}`, l = runs.get(key); if (l) l.push(o); else runs.set(key, [o]); }
    const copies: Copy[] = [], groups: PieceGroup[] = [], longM = Math.max(...list.map(long));
    for (const l of runs.values()) {
      const m = middle(l);
      groups.push({ count: l.length, at: [m[0] - mid[0], m[1] - mid[1], m[2] - mid[2]], reachM: Math.max(...l.map(o => from(o, m) + reach(o))) });
      for (const o of l) copies.push({ a: [rows[o + 1]!, rows[o + 2]!, rows[o + 3]!, rows[o + 4]! - mid[0]!], b: [rows[o + 5]!, rows[o + 6]!, rows[o + 7]!, rows[o + 8]! - mid[1]!], c: [rows[o + 9]!, rows[o + 10]!, rows[o + 11]!, rows[o + 12]! - mid[2]!] });
    }
    return { mid, copies, groups, lot: { place: id, mesh: k, leaf: b.leaf, low: b.low, high: b.high, longM, seenM: longM / PIXEL, reachM: Math.max(...list.map(o => from(o, mid) + reach(o))) } };
  });
}
export function itemsOf(id: CragPlace, frame: string): Item<Lot, Copy>[] {
  let all = known.get(id);
  if (!all) { const p = cragPlace(`crag-${id}`); known.set(id, all = lots(id).map((l, n) => ({ n, place: { frame, offset: [...there({ R: p.R, from: [0, 0] }, l.mid[0], l.mid[1], l.mid[2] + p.lift)] as [number, number, number], turn: TURN }, data: l.lot, pieces: l.copies, groups: l.groups }))); }
  return all[0]?.place.frame === frame ? all : all.map(i => ({ ...i, place: { ...i.place, frame } }));
}
export function mesh(l: Lot, share: number): Made {
  const { corners, faces } = meshOf(l.place, l.mesh, share), f = new Float32Array(corners.buffer), n = corners.length / 7, words = new Uint32Array(n * WORDS), out = new Float32Array(words.buffer);
  for (let i = 0; i < n; i++) { out.set(f.subarray(7 * i, 7 * i + 3), WORDS * i); words[WORDS * i + 3] = packNormal([f[7 * i + 3]!, f[7 * i + 4]!, f[7 * i + 5]!]); }
  return { index: faces as Uint32Array<ArrayBuffer>, words };
}
// source: crags/rust/src/glacial/valley.rs and land/places.rs, lake and valley limestone
const material = (lot: Lot) => lot.leaf ? KINDS.leaf() : KINDS.limestone();
const laidAt = (site: string | undefined): CragPlace | null => site === 'crag-lake' || site === 'crag-valley' ? site.slice(5) as CragPlace : null;
export const laidThings = worldKind({
  id: 'laid-things',
  // source: 0.7 GB and a minute and a half to lay the valley, measured on Node: one worker does it for all its cells
  alone: true,
  under: ['body'],
  wanted: s => s.spheres.some(x => { const m = x.land?.made && siteOf(x.land.made); return !!m && !!laidAt(m.site); }) ? {} : null,
  place: {
    layers: [{ cellM: 1000, reachM: 9000 }],
    *items(ctx, cell) {
      const made = ctx.body?.land?.made, id = laidAt((made && siteOf(made))?.site); if (!id) return;
      const n = 2 ** cell.level; for (const i of itemsOf(id, cell.frame)) { const a = faceOf(i.place.offset); if (a.face === cell.at[0] && Math.floor((a.u + 1) / 2 * n) === cell.at[1] && Math.floor((a.v + 1) / 2 * n) === cell.at[2]) yield i; }
    },
  },
  reachM: i => i.data.reachM,
  rangeM: l => [0, l.seenM],
  levels: [
    { error: (l: Lot) => ({ lengthM: 0.12 * l.longM, light: 0.1 }), corners: 24, bytes: () => 0 },
    ...SHARE.map((share, i) => ({ error: (l: Lot) => ({ lengthM: (l.leaf ? [0.02, 0.006, 0.001] : [0.01, 0.005, 0.001])[i]! * l.longM, light: 0.01 }), needs: { job: `cut${i}` }, bytes: (l: Lot) => l.leaf ? share * 15000 * 4 * WORDS + share * 7500 * 12 : 60000 })),
  ],
  row: { fixed: { low: 'vec3f', leaf: 'f32', high: 'vec3f', mat: 'material' } },
  fixed: (l: Lot) => ({ low: l.low, leaf: Number(l.leaf), high: l.high, mat: material(l) }),
  piece: { row: { fixed: { a: 'vec4f', b: 'vec4f', c: 'vec4f' } }, values: (p: Copy) => ({ a: p.a, b: p.b, c: p.c }) },
  solid: { estimateMs: 60, keep: CRAG_MAKER, stuff: material, of: (l: Lot) => l.leaf ? null : l, at: (c: Copy) => ({ rows: [...c.a, ...c.b, ...c.c] }), faces: (l: Lot) => facesOf(mesh(l, 1), WORDS) },
  jobs: Object.fromEntries(SHARE.map((share, i) => [`cut${i}`, { estimateMs: 60, keep: `${CRAG_MAKER}|${WORDS}|${share}`, run: (l: Lot) => mesh(l, l.leaf ? share : 1) }])),
});
