/**
 * The owner's drawings laid on a galaxy: arms, bar, ring, core, nuclear spiral, envelope, whole sketches. What is laid, which drawing and how large is the first engine's own text
 * (parts.ts: picks, vectorRows, coreInstances). It is asked once, through a camera that looks straight down at one unit a pixel, so its matrices lay a drawing on the disc's plane; from
 * there each line, dot and blob is a thing in space, as kernels/vector.ts expanded them on the page. What always faces the reader (a core, a smooth or an edge-on sketch) lies on a board:
 * offsets along the disc's own line on the page and across it, flattened as the disc is tipped, but never past `least`.
 */
import type { Vec3 } from '../curves';
import { chain, PLATE, UNIT_SCALE } from '../camera';
import { dotWidth } from '../dots';
import type { Params } from '../params';
import { coreInstances, describeParts, rewind, vectorRows, type CompanionPick, type VectorRow } from '../parts';
import type { DrawingsMeta, Variation } from '../variation';
import { densifyCount, type VectorAtlas, type VectorSheet } from '../vector';

/** Which drawings: always there, only when a sketch is asked for, or only while such a thing crosses the lens (lens-marks.ts). */
export const GROUPS = ['base', 'arms', 'whole', 'envelope', 'trail', 'cosmic', 'ghost'] as const;
export type Group = typeof GROUPS[number];
/** `fades`: starlight, which a tipped disc loses (inclKeep). */
export interface Laid { group: Group; fades: boolean; alpha: number; /** 'page': nailed to the page, `centre` as shares of it, and the rest in px of a page of 800. 'ghost': a board that hangs where a star at `centre` throws its reflection, across the middle of the page at .32 of the way. */ board: boolean | 'page' | 'ghost'; centre: Vec3; normal: Vec3; /** Below 0: as much, and seen from behind it is the other way round. */ least: number }
export interface Pen extends Laid { a: Vec3; b: Vec3; ps: number }
/** A drawing of a sheet. u, v: its two sides. `wide`: a dot is as wide on every page (px of 800), times `grow` with the zoom between .8 and 1.6, times the pen; `grow` 0: always as wide as it says; below 0, without `wide`: never made thicker than u and v say. */
export interface Stamp extends Laid { at: Vec3; u: Vec3; v: Vec3; sheet: 'dots' | 'knots' | 'cores' | 'sparks' | 'pieces'; tile: number; wide: number; grow: number; /** Its own ink, as `inkOf` packs it; without one the key ink. */ own?: number }
/** A dot by itself in space, as wide on every page. */
export const loose = (group: Group, at: Vec3, wide: number, tile: number, rot: number): Stamp => ({ group, fades: false, alpha: 1, board: false, centre: [0, 0, 0], normal: [0, 0, 1], least: 1, at, u: [Math.cos(rot), Math.sin(rot), 0], v: [-Math.sin(rot), Math.cos(rot), 0], sheet: 'dots', tile, wide, grow: 0 });
/** A piece of one of the owner's long strokes: its corners (the start's two sides, then the end's), how far along the row it begins and ends, and the row. */
export interface Quad { board: boolean; p: [Vec3, Vec3, Vec3, Vec3]; from: number; to: number; row: number; alpha: number }
export interface Placed { pens: Pen[]; stamps: Stamp[]; quads?: Quad[] }
export type Sketches = Record<'arms' | 'whole' | 'env' | 'rings' | 'bars' | 'companions' | 'sstars', VectorSheet>;

const DOWN = { incl: 0, az: 0, pa: 0, winding: 1 as const, zoom: 1 / UNIT_SCALE };
/** Puts drawings down into `out`: each line, dot and blob of a row a thing by itself. */
export function layer(out: Placed, P0: Params, V: Variation, meta: DrawingsMeta & { vectors: Partial<Sketches> }, place: (p: Vec3) => Vec3) {
  const dot = (hash: number) => V.dotPool[hash % Math.max(1, V.dotPool.length)] ?? 0, middle = place([0, 0, 0]);
  return (r: VectorRow, group: Group, own?: Pick<Laid, 'centre' | 'normal' | 'least'> & Partial<Pick<Laid, 'board'>>) => {
    const sheet = meta.vectors[r.atlas as keyof Sketches], rec = sheet?.vec[r.tile]; if (!rec) return; const type = r.atlas === 'whole' ? sheet!.type?.[r.tile] ?? '' : '', upright = type.startsWith('edge-on') || type === 'smooth:elongated', board = own ? own.board ?? true : upright || type === 'smooth' || r.atlas === 'env' && P0.bulge >= .99, [m0, m1, m2, m3] = r.m, sc = Math.sqrt(Math.abs(m0 * m3 - m1 * m2));
    const flat = (x: number, y: number): Vec3 => [r.x - PLATE / 2 + m0 * x + m2 * y, r.y - PLATE / 2 + m1 * x + m3 * y, 0], at = (x: number, y: number) => { const [X, Y] = r.warp ? rewind(x, y, r.warp.dk, r.warp.flip) : [x, y], p = flat(X, Y); return board ? p : place(p); };
    const laid: Laid = { group, fades: true, alpha: 1, board, centre: middle, normal: [0, 0, 1], least: upright ? 1 : P0.bulgeFlat, ...(own && { ...own, fades: false }) };
    for (const l of rec.l) for (let k = 2; k < l.length; k += 2) { const [ax, ay, bx, by] = [l[k - 2]!, l[k - 1]!, l[k]!, l[k + 1]!], n = r.warp ? densifyCount(ax, ay, bx, by) : 1; for (let i = 0; i < n; i++) { const a = at(ax + (bx - ax) * i / n, ay + (by - ay) * i / n), b = at(ax + (bx - ax) * (i + 1) / n, ay + (by - ay) * (i + 1) / n); if (r.warp && Math.hypot(a[0] - b[0], a[1] - b[1]) > 22 / UNIT_SCALE) continue; out.pens.push({ ...laid, a, b, ps: r.ps }); } }
    for (const [x, y, q] of rec.d as [number, number, number][]) { const tile = dot(Math.abs(Math.round(x * 997 + y * 131))); out.stamps.push({ ...laid, at: at(x, y), u: [1, 0, 0], v: [0, 1, 0], sheet: 'dots', tile, ...(board === 'page' ? { wide: dotWidth(meta.dots.size[tile] ?? 8) * Math.max(.55, r.ps) * Math.min(1.6, Math.max(.8, 2 * q * sc * .42 / 2.6)), grow: 0 } : { wide: dotWidth(meta.dots.size[tile] ?? 8) * Math.max(.55, r.ps), grow: 2 * q * sc * UNIT_SCALE * .42 / 2.6 }) }); }
    for (const [x, y, rx, ry, t = 0] of rec.b as [number, number, number, number, number?][]) { const c = Math.cos(t), s = Math.sin(t), p = at(x, y), step = (ex: number, ey: number): Vec3 => { const f = flat(ex, ey), o = flat(0, 0), v: Vec3 = [f[0] - o[0], f[1] - o[1], 0]; if (board) return v; const q = place(v), z = place([0, 0, 0]); return [q[0] - z[0], q[1] - z[1], 0]; }; out.stamps.push({ ...laid, at: p, u: step(1.7 * rx * c, 1.7 * rx * s), v: step(-1.7 * ry * s, 1.7 * ry * c), sheet: 'knots', tile: V.knotPool[Math.abs(Math.round(x * 991)) % V.knotPool.length] ?? 0, wide: 0, grow: 0 }); }
  };
}
/** `place`: from the first engine's frame onto our disc. `beside`: small galaxies, where ours stand (sky.ts picks their drawings). */
export function placedDrawings(P0: Params, V: Variation, meta: DrawingsMeta & { vectors: Partial<Sketches> }, place: (p: Vec3) => Vec3, beside: readonly CompanionPick[] = []): Placed {
  const out: Placed = { pens: [], stamps: [] }, middle = place([0, 0, 0]), lay = layer(out, P0, V, meta, place);
  const ask = (more: Partial<Params>, group: Group, only: readonly VectorAtlas[]) => { const P = { ...P0, bubbles: 0, ...more }, parts = describeParts(P, V, meta, 0); for (const r of vectorRows(P, V, meta, parts, DOWN)) if (only.includes(r.atlas)) lay(r, group); return parts; };
  const base = ask({}, 'base', ['bars', 'rings']); ask({ armStyle: 'drawn' }, 'arms', ['arms']); ask({ whole: 1 }, 'whole', ['whole']); ask({ envelope: 1 }, 'envelope', ['env']);
  for (const c of beside) lay({ atlas: 'companions', tile: c.tile, x: PLATE / 2, y: PLATE / 2, alpha: 1, ps: 1, m: chain([Math.cos(c.spin), Math.sin(c.spin), -Math.sin(c.spin), Math.cos(c.spin)], [c.scale, 0, 0, c.scale]) }, 'base', { centre: c.w, normal: c.n, least: -.35 });
  coreInstances(P0, meta, DOWN, null, base.picks.nuclear).forEach((c, i) => { const [a, b, x, y] = c.m, board = i === 0; out.stamps.unshift({ group: 'base', fades: false, alpha: c.alpha, board, centre: middle, normal: [0, 0, 1], least: P0.bulgeFlat, at: board ? [0, 0, 0] : middle, u: board ? [a, b, 0] : place([a, b, 0]), v: board ? [x, y, 0] : place([x, y, 0]), sheet: 'cores', tile: c.layer, wide: 0, grow: 0 }); });
  return out;
}
/** Carried with its galaxy to where that stands in a scene; what a tide would tear is left out (tide.ts). */
export function carried(p: Placed, at: (p: Vec3) => Vec3, rest: (p: Vec3) => Vec3, scale: number, tear: number): Placed {
  const o = rest([0, 0, 0]), stood = (n: Vec3) => { const z = rest(n); return [0, 1, 2].map(c => (z[c]! - o[c]!) / scale) as Vec3; }, turn = (v: Vec3): Vec3 => { const q = rest(v); return [q[0] - o[0], q[1] - o[1], q[2] - o[2]]; }, grown = (v: Vec3): Vec3 => [v[0] * scale, v[1] * scale, 0], far = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  return { pens: p.pens.flatMap(q => { const a = q.board ? grown(q.a) : at(q.a), b = q.board ? grown(q.b) : at(q.b); return !q.board && far(a, b) > tear * (scale * far(q.a, q.b) + .8 / UNIT_SCALE) ? [] : [{ ...q, a, b, centre: rest(q.centre), normal: stood(q.normal), fades: false }]; }), stamps: p.stamps.map(q => ({ ...q, at: q.board ? grown(q.at) : at(q.at), u: q.wide ? q.u : q.board ? grown(q.u) : turn(q.u), v: q.wide ? q.v : q.board ? grown(q.v) : turn(q.v), centre: rest(q.centre), normal: stood(q.normal), fades: false })) };
}

/** For the card, 24 numbers each, the groups one after the other; `from`: where each group begins, and the end. */
const sorted = <T extends Laid>(list: readonly T[]) => { const by = GROUPS.map(g => list.filter(q => q.group === g)), from = [0]; for (const b of by) from.push(from.at(-1)! + b.length); return { list: by.flat(), from }; };
const boardOf = (q: Laid) => q.board === 'page' ? 2 : q.board === 'ghost' ? 3 : Number(q.board);
export interface Rows { rows: Float32Array<ArrayBuffer>; from: number[] }
export function penRows(p: Placed): Rows { const { list, from } = sorted(p.pens); return { from, rows: Float32Array.from(list.flatMap(q => [...q.a, q.ps, ...q.b, q.alpha, ...q.centre, boardOf(q), ...q.normal, q.least, Number(q.fades), 0, 0, 0, 0, 0, 0, 0])) }; }
export const quadRows = (list: readonly Quad[]): Float32Array<ArrayBuffer> => { const out = new Float32Array(24 * list.length); list.forEach((q, i) => out.set([...q.p[0], q.from, ...q.p[1], q.to, ...q.p[2], q.row, ...q.p[3], q.alpha, Number(q.board)], 24 * i)); return out; };
/** An ink in one number, 1 and up: eight bits a colour, which a float holds whole. */
export const inkOf = (c: readonly [number, number, number]) => 1 + c.reduce((n, v) => 256 * n + Math.round(255 * v), 0);
export const rgbOf = (n: number): [number, number, number] => [n - 1 >> 16 & 255, n - 1 >> 8 & 255, n - 1 & 255].map(v => v / 255) as [number, number, number];
export function stampRows(p: Placed, sheet: Stamp['sheet'], cell: number, cols: number, /** Share of its cell that each dot fills. */ fill?: readonly number[]): Rows { const { list, from } = sorted(p.stamps.filter(q => q.sheet === sheet)); return { from, rows: Float32Array.from(list.flatMap(q => [...q.at, q.tile, ...q.u, q.wide / (q.wide ? fill?.[q.tile] ?? 1 : 1), ...q.v, q.alpha, ...q.normal, q.least, boardOf(q), Number(q.fades), q.own ?? 0, q.grow, 256 * cell + cols, ...q.centre])) }; }
