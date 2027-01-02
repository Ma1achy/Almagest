import { keyed, pieceRock } from './rock';
import { facesOf, turnedRows } from '../../../engine/simulate/solid/geometry/bodies';
import { worldKind } from '../../../engine/run/things/kind';
import type { PieceGroup } from '../../../makers/shared/records/things';
import type { Quat } from '../../../core/physics/matter/types';
import type { Vector3 } from '../../../core/physics/matter/types';
import { hasLoad, madeCell } from '../../../engine/run/things/ground/made';
import { ballMesh } from '../../../engine/simulate/surface/ball';
import { packNormal } from '../../../core/math/geometry/normal';
import { mat3ToQuat } from '../../../core/physics/frames/rotation';
import { EACH, GROUND_MAKER, LOADS, MAKERS, PIECE, SKIN, USED, VALLEY_MAKER, VARIANTS, aboutPlace, castOf, classM, handLaid, isRiver, levelAt, piecesIn, skinOf, type Maker } from '../../../makers/land/local-ground/core';
import { isStony } from '../../../makers/land/local-ground/makers';

export interface Patch { maker: Maker; size: number;   shape: number;   hand?: number; widthM: number; reachM: number; seenM: number; dust: readonly [number, number, number, number]; bare: boolean }
type Metres = number;

export interface Lump {
  at: Vector3;
  turn: Quat;
  mirrored: boolean;
  sizeM: number;
  shape: number;
  tone: number;
  half: Vector3;
  sent?: Vector3;
  over: Metres;
  rough: readonly number[];
}
export const CLASSES = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const WETTED = -1e5;
const DRY = 1e6, HAND = 100000, CELL = 128, SEEN = 450, BLOCKS = 8;
export const SPLITS = [4, 12, 24, 40] as const, POINT_WORDS = 5;
const CELLS = [170, 100, 60, 34] as const, SHARE = [0.25, 0.5, 1] as const;
const ALONE = 2;
export const pointsOf = (n: number) => 10 * n * n + 2;
const minus = (a: Vector3, b: Vector3): Vector3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const REACH = 0.75;

export const HEAD = 2, FAR = 0.8, ROUGH = ballMesh(2), ROUGH_WORDS = Math.ceil(ROUGH.points.length / 4), roughs = new Map<string, readonly number[]>();
function roughOf(maker: Maker, id: number): readonly number[] {
  const key = `${maker},${id}`, had = roughs.get(key);
  if (had) return had;
  const s = skinOf(maker, id, ROUGH.points.flat(), 0.3), out = Array<number>(ROUGH_WORDS).fill(0);
  ROUGH.points.forEach((_, i) => { const r = Math.hypot(s[i * SKIN]!, s[i * SKIN + 1]!, s[i * SKIN + 2]!); out[i >> 2] = (out[i >> 2]! | Math.round(255 * Math.min(r / FAR, 1)) << 8 * (i & 3)) >>> 0; });
  roughs.set(key, out);
  return out;
}

export function lumpOf(maker: Maker, w: Uint32Array, f: Float32Array, o: number, at: Vector3, over = DRY): Lump {
  const row = (k: number): Vector3 => [f[o + 4 + 3 * k]!, f[o + 5 + 3 * k]!, f[o + 6 + 3 * k]!];
  const x = row(0), y = row(1), z = row(2);
  const right = dot([x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], z) > 0;
  const v: Vector3 = right ? y : [-y[0], -y[1], -y[2]];
  const id = w[o + 13]!;
  return { at, over, turn: mat3ToQuat([x[0], v[0], z[0], x[1], v[1], z[1], x[2], v[2], z[2]]), mirrored: !right, sizeM: f[o + 3]!, shape: Math.floor(id / EACH) * VARIANTS + id % VARIANTS, tone: f[o + 15]!, half: [f[o + 16]!, f[o + 17]!, f[o + 18]!], sent: keyed(maker) ? undefined : [f[o + 19]!, f[o + 20]!, f[o + 21]!], rough: roughOf(maker, id) };
}
function overWater(maker: Maker, w: Uint32Array, f: Float32Array, wet = 0): (o: number) => number {
  if (wet > 0) return () => WETTED * wet;
  if (!isRiver(maker) || !w.length) return () => DRY;
  const level = levelAt(maker, Float32Array.from({ length: 2 * w.length / PIECE }, (_, i) => f[(i >> 1) * PIECE + (i & 1)]!));
  return o => { const z = level[o / PIECE]!; return z < -1e6 ? DRY : f[o + 2]! - z; };
}
const sizeOf = (id: number) => Math.floor(id % EACH / VARIANTS);

const byte = (x: number) => Math.round(255 * Math.min(Math.max(x, 0), 1));
function put(rock: boolean, words: Uint32Array, f: Float32Array, o: number, s: Float32Array, q: number): void {
  const root = (c: number) => byte(Math.sqrt(Math.min(Math.max(s[q + 6 + c]!, 0), 1)));
  f[o] = s[q]!; f[o + 1] = s[q + 1]!; f[o + 2] = s[q + 2]!; words[o + 3] = packNormal([s[q + 3]!, s[q + 4]!, s[q + 5]!]);
  words[o + 4] = rock ? byte(s[q + 11]!) << 16 : (root(0) | root(1) << 8 | root(2) << 16 | byte(s[q + 9]!) << 24) >>> 0;
}
export function bodies(maker: Maker, size: number, n: number): { index: Uint32Array<ArrayBuffer>; words: Uint32Array<ArrayBuffer> } {
  const rock = keyed(maker);
  const { points, index } = ballMesh(n), kinds = aboutPlace(maker).shapes / EACH, words = new Uint32Array(HEAD + kinds * VARIANTS * points.length * POINT_WORDS), f = new Float32Array(words.buffer), ways = points.flat();
  words[1] = points.length;
  for (let k = 0; k < kinds; k++) for (let v = 0; v < USED[size]!; v++) {
    const s = skinOf(maker, k * EACH + size * VARIANTS + v, ways, 1.1 / n), first = HEAD + (k * VARIANTS + v) * points.length * POINT_WORDS;
    for (let i = 0; i < points.length; i++) put(rock, words, f, first + i * POINT_WORDS, s, i * SKIN);
  }
  return { index, words };
}
function ballOf(maker: Maker, id: number, n: number): { index: Uint32Array<ArrayBuffer>; words: Uint32Array<ArrayBuffer> } {
  const rock = keyed(maker);
  const { points, index } = ballMesh(n), words = new Uint32Array(HEAD + points.length * POINT_WORDS), f = new Float32Array(words.buffer), s = skinOf(maker, id, points.flat(), 1.1 / n);
  for (let i = 0; i < points.length; i++) put(rock, words, f, HEAD + i * POINT_WORDS, s, i * SKIN);
  return { index, words };
}
export function meshes(maker: Maker, size: number, shape: number, level: 0 | 1 | 2, hand?: number): { index: Uint32Array<ArrayBuffer>; words: Uint32Array<ArrayBuffer> } {
  const rock = keyed(maker);
  const cells = Math.round(CELLS[size]! * SHARE[level]), id = (k: number, v: number) => k * EACH + size * VARIANTS + v;
  if (shape >= 0 || hand !== undefined) {
    const one = castOf(maker, hand ?? id(Math.floor(shape / VARIANTS), shape % VARIANTS), cells);
    if (!one) return bodies(maker, size, SPLITS[level + 1]!);
    const words = new Uint32Array(HEAD + one.corners.length / SKIN * POINT_WORDS), f = new Float32Array(words.buffer);
    for (let i = 0; i < one.corners.length / SKIN; i++) put(rock, words, f, HEAD + i * POINT_WORDS, one.corners, i * SKIN);
    return { index: new Uint32Array(one.index), words };
  }
  const shapes = aboutPlace(maker).shapes / EACH * VARIANTS, all = Array.from({ length: shapes }, (_, k) => k % VARIANTS < USED[size]! ? castOf(maker, id(Math.floor(k / VARIANTS), k % VARIANTS), cells) : null);
  if (all.every(x => !x)) return bodies(maker, size, SPLITS[level + 1]!);
  const most = Math.max(...all.map(x => x?.index.length ?? 0)), sum = all.reduce((n, x) => n + (x ? x.corners.length / SKIN : 0), 0), words = new Uint32Array(HEAD + shapes * most + sum * POINT_WORDS), f = new Float32Array(words.buffer);
  words[0] = most; words[1] = shapes;
  let first = 0;
  all.forEach((x, k) => {
    if (!x) return;
    for (let i = 0; i < most; i++) words[HEAD + k * most + i] = first + (x.index[i] ?? x.index[0]!);
    for (let i = 0; i < x.corners.length / SKIN; i++) put(rock, words, f, HEAD + shapes * most + (first + i) * POINT_WORDS, x.corners, i * SKIN);
    first += x.corners.length / SKIN;
  });
  return { index: Uint32Array.from({ length: most }, (_, i) => i), words };
}
const keys = new Map<string, object>(), libraryOf = (p: Patch) => { const k = `${p.maker},${p.size},${p.shape},${p.hand}`; return keys.get(k) ?? keys.set(k, { maker: p.maker, size: p.size, shape: p.shape, ...p.hand !== undefined && { hand: p.hand } }).get(k)!; };
type Library = { maker: Maker; size: number; shape: number; hand?: number };
const roughly = new Map<string, Library>(), ofSize = (p: Patch): Library => { if (p.hand !== undefined) return libraryOf(p) as Library; const k = `${p.maker},${p.size}`; return roughly.get(k) ?? roughly.set(k, { maker: p.maker, size: p.size, shape: -1 }).get(k)!; };
const near = (level: 0 | 1 | 2, estimateMs: number) => ({ estimateMs, keep: `${GROUND_MAKER}.${VALLEY_MAKER}|edge own ${level}`, of: libraryOf, run: (q: Library) => meshes(q.maker, q.size, q.shape, level, q.hand) });
const cell = (level: 0 | 1 | 2) => ({ error: (p: Patch) => ({ lengthM: 0.3 * p.widthM / (CELLS[p.size]! * SHARE[level]), light: 0.01 }) });

export const groundPieces = worldKind({
  id: 'ground-pieces',
  under: ['body'],
  wanted: s => s.spheres.some(x => x.land?.strewn || x.land?.place || hasLoad(x.land)) ? {} : null,
  fields: { reads: ['land.relief'] },
  place: {
    layers: CLASSES.map(l => ({ cellM: CELL * classM(l), reachM: SEEN * classM(l) })),
    *items(ctx, cell) {
      const l = CLASSES[cell.layer ?? 0]!, d = classM(l), body = ctx.body, made = body && madeCell(body, cell, dir => ctx.fields.at('land.relief', { body: body.id, dir, radiusM: body.radiusM })), maker = made?.maker;
      if (!made || !maker || !isStony(maker) || maker === 'beech wood') return;
      const w = piecesIn(maker, l, made.box), f = new Float32Array(w.buffer), wet = 0.85 * (body.land?.place?.wetRock ?? 0), over = overWater(maker, w, f, wet), blocks: Lump[][][] = USED.map(() => Array.from({ length: BLOCKS * BLOCKS }, () => []));
      for (let o = 0; o < w.length; o += PIECE) {
        const [x, y, z] = [f[o]!, f[o + 1]!, f[o + 2]!];
        if (Math.hypot(x, y) > made.wholeM || x < made.box[0] || x > made.box[2] || y < made.box[1] || y > made.box[3]) continue;
        const p = made.there(x, y, z), at = made.uv(p);
        if (at) blocks[sizeOf(w[o + 13]!)]![Math.floor(at[1] * BLOCKS) * BLOCKS + Math.floor(at[0] * BLOCKS)]!.push(lumpOf(maker, w, f, o, made.own(p), over(o)));
      }
      const { dust, dustSent } = aboutPlace(maker), bare = !body.air;
      if (cell.layer === 0) {
        const h = handLaid(maker), g = new Float32Array(h.buffer), over = overWater(maker, h, g, wet);
        for (let o = 0; o < h.length; o += PIECE) { const p = made.there(g[o]!, g[o + 1]!, g[o + 2]!); if (!made.uv(p)) continue; const item = patch(HAND + o / PIECE, { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, { maker, size: 0, shape: -1, hand: h[o + 13]!, widthM: g[o + 3]!, seenM: SEEN * Math.max(g[o + 3]!, 1), dust: [...dustSent, dust], bare }, [[lumpOf(maker, h, g, o, made.own(p), over(o))]]); if (item) yield item; }
      }
      const own = castOf(maker, 0, 6) !== null;
      for (let size = 0; size < blocks.length; size++) for (const shape of own && size < ALONE ? new Set(blocks[size]!.flat().map(x => x.shape)) : [-1]) { const item = patch(shape < 0 ? size : USED.length + size * 1000 + shape, { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, { maker, size, shape, widthM: d, seenM: SEEN * d, dust: [...dustSent, dust], bare }, shape < 0 ? blocks[size]! : blocks[size]!.map(b => b.filter(x => x.shape === shape))); if (item) yield item; }
    },
  },
  reachM: item => item.data.reachM,
  levels: [
    { error: p => ({ lengthM: 0.1 * p.widthM, light: 0.01 }), corners: ROUGH.index.length, bytes: () => 0 },
    { error: p => ({ lengthM: 0.05 * p.widthM, light: 0.01 }), needs: { job: 'rough' }, bytes: p => bytesOf(p) },
    { ...cell(0), needs: { job: 'cut' }, bytes: () => 3e6 }, { ...cell(1), needs: { job: 'fine' }, bytes: () => 8e6 }, { ...cell(2), needs: { job: 'own' }, bytes: () => 16e6 },
  ],
  row: { fixed: { reach: 'f32', dust: 'vec4f', bare: 'f32', keyed: 'u32', mat: 'material' } },
  fixed: (p: Patch) => ({ reach: p.seenM, dust: p.dust, mat: pieceRock(p.maker), keyed: Number(keyed(p.maker)), bare: Number(p.bare) }),
  piece: { row: { fixed: { at: 'vec3f', over: 'f32', turn: 'quat', size: 'f32', shape: 'u32', half: 'vec3f', sent: 'u32', ...Object.fromEntries(Array.from({ length: ROUGH_WORDS }, (_, i) => [`far${i}`, 'u32' as const])) } }, values: (s: Lump) => ({ ...Object.fromEntries(s.rough.map((x, i) => [`far${i}`, x])), at: s.at, over: s.over, turn: s.turn, size: s.sizeM, half: s.half, shape: s.shape | Number(s.mirrored) << 15 | Math.round((s.tone + 1) * 127.5) << 16,
    sent: s.sent ? s.sent.reduce((a, x, c) => a | Math.round(255 * Math.sqrt(Math.min(x, 1))) << 8 * c, 0) >>> 0 : 0 }) },
  solid: {
    estimateMs: 900, keep: `${GROUND_MAKER}.${VALLEY_MAKER}`, of: ofSize, at: (s: Lump, p: Patch) => s.sizeM < 0.12 ? null : { rows: turnedRows(s.turn, s.sizeM, s.at, s.mirrored), part: p.hand === undefined ? s.shape : 0 },
    faces: (q: Library) => {
      const { words, index } = q.hand === undefined ? bodies(q.maker, q.size, SPLITS[0]) : ballOf(q.maker, q.hand, SPLITS[0]), each = pointsOf(SPLITS[0]), n = index.length, shapes = Math.floor((words.length - HEAD) / POINT_WORDS / each), all = new Uint32Array(shapes * n);
      for (let k = 0; k < shapes; k++) for (let i = 0; i < n; i++) all[k * n + i] = index[i]! + k * each;
      return { ...facesOf({ words, index: all }, POINT_WORDS, HEAD), parts: Uint32Array.from({ length: shapes + 1 }, (_, k) => k * n) };
    },
  },
  jobs: { rough: { estimateMs: 900, keep: `${GROUND_MAKER}.${VALLEY_MAKER}|edge rough`, of: ofSize, run: (q: Library) => q.hand === undefined ? bodies(q.maker, q.size, SPLITS[0]) : ballOf(q.maker, q.hand, SPLITS[0]) }, /* source: measured on M3 (Mars, size 1) */ cut: near(0, 3000), fine: near(1, 15000), own: near(2, 70000) },
});
function bytesOf(p: Patch): number { return MAKERS.includes(p.maker as never) || LOADS.includes(p.maker as never) || p.maker.startsWith('wide') ? 4 * aboutPlace(p.maker).shapes / EACH * VARIANTS * POINT_WORDS * pointsOf(SPLITS[0]) : 0; }

export function patch(n: number, place: { frame: string; offset: [number, number, number]; turn: Quat }, data: Omit<Patch, 'reachM'>, blocks: readonly (readonly Lump[])[]) {
  const pieces = blocks.flat(), body = REACH * data.widthM;
  if (!pieces.length) return null;
  const groups = blocks.filter(b => b.length).map((b): PieceGroup => {
    const mid = (k: 0 | 1 | 2) => (Math.min(...b.map(s => s.at[k])) + Math.max(...b.map(s => s.at[k]))) / 2;
    const at: Vector3 = [mid(0), mid(1), mid(2)];
    return { count: b.length, at, reachM: body + Math.max(...b.map(s => Math.hypot(...minus(s.at, at)))) };
  });
  return { n, place, data: { ...data, reachM: body + Math.max(...pieces.map(s => Math.hypot(...s.at))) }, pieces, groups };
}
