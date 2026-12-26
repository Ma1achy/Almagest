/**
 * Rocks and stones of a place made by hand (src/makers/ground): where each lies, how it came to rest, its body and its colours are the maker's own. Here they only become things
 * of the engine: patches of one size. From afar a body is met along the ways of a ball, so that all have the same triangles; near by it is the maker's own mesh, with its overhangs and pits.
 */
import { facesOf, turnedRows } from '../../engine/solid/bodies';
import { kind, type PieceGroup, type Quat } from '../../engine/kind';
import { substance } from '../../engine/matter/substances';
import type { V3 } from '../../core/matter-types';
import { hasLoad, madeCell } from '../../engine/made-land';
import { ballMesh, packNormal } from '../../engine/surface/ball';
import { mat3ToQuat } from '../../core/camera';
import { EACH, GROUND_MAKER, LOADS, MAKERS, PIECE, SKIN, USED, VALLEY_MAKER, VARIANTS, aboutPlace, castOf, classM, handLaid, isRiver, levelAt, piecesIn, skinOf, type Maker } from '../../makers/ground/core';
import { isStony } from '../../makers/ground/makers';
import wgsl from './pieces.wgsl?raw';

/** `size`: 0 to 3, of the bodies (makers/ground/core.ts USED). `seenM`: how far from the eye pieces of this patch are drawn. */
export interface Patch { maker: Maker; size: number; /** All its pieces have this shape; -1: any of their size. */ shape: number; /** A body put down by hand, by the maker's own number: it is alone in its patch. */ hand?: number; widthM: number; reachM: number; seenM: number; dust: readonly [number, number, number, number] }
/** `shape`: kind times VARIANTS and the variant. `mirrored`: across its second axis. */
export interface Lump { at: V3; turn: Quat; mirrored: boolean; sizeM: number; shape: number; tone: number; half: V3; sent: V3; /** Its middle over the water of a river, m; DRY where there is none. */ over: number; /** Its body roughly: how far it reaches along each of the 42 ways of the coarsest ball, over FAR, a byte each. */ rough: readonly number[] }
/** Classes of the maker's lattice that are things: 4 m to 3 cm. The finer ones, and all that is far, are bumps and colour in the pages. */
export const CLASSES = [1, 2, 3, 4, 5, 6, 7, 8] as const;
/** `over` of a piece that is wet all over: so much below nothing, times its share of the wet (pieces.wgsl). */
const WETTED = -1e5;
const DRY = 1e6, HAND = 100000, CELL = 128, SEEN = 450, BLOCKS = 8;
/** Triangles along an edge of the ball for each level with a body, and words a corner. */
export const SPLITS = [4, 12, 24, 40] as const, POINT_WORDS = 5;
/** Cells along the long axis of a body of each size, as the old maker had them for its pictures (core/src/scenes.rs `make`), and which share of them the three near levels have. */
const CELLS = [170, 100, 60, 34] as const, SHARE = [0.25, 0.5, 1] as const;
/** Bodies of these sizes have a mesh to themselves, made when it is needed: they are large and few. */
const ALONE = 2;
export const pointsOf = (n: number) => 10 * n * n + 2;
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** The farthest a body reaches from its middle, its width 1. */
const REACH = 0.75;

const HEAD = 2, FAR = 0.8, ROUGH = ballMesh(2), ROUGH_WORDS = Math.ceil(ROUGH.points.length / 4), roughs = new Map<string, readonly number[]>();
/** The coarsest body goes with each piece, so that none is ever an egg while its finer ones are made. Two thousandths of a second a shape, once. */
function roughOf(maker: Maker, id: number): readonly number[] {
  const key = `${maker},${id}`, had = roughs.get(key);
  if (had) return had;
  const s = skinOf(maker, id, ROUGH.points.flat(), 0.3), out = Array<number>(ROUGH_WORDS).fill(0);
  ROUGH.points.forEach((_, i) => { const r = Math.hypot(s[i * SKIN]!, s[i * SKIN + 1]!, s[i * SKIN + 2]!); out[i >> 2] = (out[i >> 2]! | Math.round(255 * Math.min(r / FAR, 1)) << 8 * (i & 3)) >>> 0; });
  roughs.set(key, out);
  return out;
}

/** From the maker's words, for pieces in one patch. `at`: where the maker's place lies on the patch's axes. */
export function lumpOf(maker: Maker, w: Uint32Array, f: Float32Array, o: number, at: V3, over = DRY): Lump {
  const row = (k: number): V3 => [f[o + 4 + 3 * k]!, f[o + 5 + 3 * k]!, f[o + 6 + 3 * k]!], x = row(0), y = row(1), z = row(2), right = dot([x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], z) > 0, v = right ? y : y.map(q => -q) as unknown as V3;
  const id = w[o + 13]!;
  return { at, over, turn: mat3ToQuat([x[0], v[0], z[0], x[1], v[1], z[1], x[2], v[2], z[2]]), mirrored: !right, sizeM: f[o + 3]!, shape: Math.floor(id / EACH) * VARIANTS + id % VARIANTS, tone: f[o + 15]!, half: [f[o + 16]!, f[o + 17]!, f[o + 18]!], sent: [f[o + 19]!, f[o + 20]!, f[o + 21]!], rough: roughOf(maker, id) };
}
/** Height over a river's water for each of its pieces, by where its words begin. */
function overWater(maker: Maker, w: Uint32Array, f: Float32Array, wet = 0): (o: number) => number {
  if (wet > 0) return () => WETTED * wet;
  if (!isRiver(maker) || !w.length) return () => DRY;
  const level = levelAt(maker, Float32Array.from({ length: 2 * w.length / PIECE }, (_, i) => f[(i >> 1) * PIECE + (i & 1)]!));
  return o => { const z = level[o / PIECE]!; return z < -1e6 ? DRY : f[o + 2]! - z; };
}
const sizeOf = (id: number) => Math.floor(id % EACH / VARIANTS);

const byte = (x: number) => Math.round(255 * Math.min(Math.max(x, 0), 1));
/** Corners from the maker's numbers. */
function put(words: Uint32Array, f: Float32Array, o: number, s: Float32Array, q: number): void {
  const root = (c: number) => byte(Math.sqrt(Math.min(Math.max(s[q + 6 + c]!, 0), 1)));
  f[o] = s[q]!; f[o + 1] = s[q + 1]!; f[o + 2] = s[q + 2]!; words[o + 3] = packNormal([s[q + 3]!, s[q + 4]!, s[q + 5]!]);
  words[o + 4] = (root(0) | root(1) << 8 | root(2) << 16 | byte(s[q + 9]!) << 24) >>> 0;
}
/**
 * Bodies as words. The first two say how to read the rest. 0 and n: corner v of shape k is number k n + v. m and n: each of n shapes has a list of m corners, and the corners follow.
 * All shapes of one size, each a ball of 20 n x n triangles pushed out to its skin.
 */
export function bodies(maker: Maker, size: number, n: number): { index: Uint32Array<ArrayBuffer>; words: Uint32Array<ArrayBuffer> } {
  const { points, index } = ballMesh(n), kinds = aboutPlace(maker).shapes / EACH, words = new Uint32Array(HEAD + kinds * VARIANTS * points.length * POINT_WORDS), f = new Float32Array(words.buffer), ways = points.flat();
  words[1] = points.length;
  for (let k = 0; k < kinds; k++) for (let v = 0; v < USED[size]!; v++) {
    const s = skinOf(maker, k * EACH + size * VARIANTS + v, ways, 1.1 / n), first = HEAD + (k * VARIANTS + v) * points.length * POINT_WORDS;
    for (let i = 0; i < points.length; i++) put(words, f, first + i * POINT_WORDS, s, i * SKIN);
  }
  return { index, words };
}
/** One body as such a ball. */
function ballOf(maker: Maker, id: number, n: number): { index: Uint32Array<ArrayBuffer>; words: Uint32Array<ArrayBuffer> } {
  const { points, index } = ballMesh(n), words = new Uint32Array(HEAD + points.length * POINT_WORDS), f = new Float32Array(words.buffer), s = skinOf(maker, id, points.flat(), 1.1 / n);
  for (let i = 0; i < points.length; i++) put(words, f, HEAD + i * POINT_WORDS, s, i * SKIN);
  return { index, words };
}
/** The maker's own meshes: of one shape, or of all shapes of a size. */
export function meshes(maker: Maker, size: number, shape: number, level: 0 | 1 | 2, hand?: number): { index: Uint32Array<ArrayBuffer>; words: Uint32Array<ArrayBuffer> } {
  const cells = Math.round(CELLS[size]! * SHARE[level]), id = (k: number, v: number) => k * EACH + size * VARIANTS + v;
  if (shape >= 0 || hand !== undefined) {
    const one = castOf(maker, hand ?? id(Math.floor(shape / VARIANTS), shape % VARIANTS), cells);
    if (!one) return bodies(maker, size, SPLITS[level + 1]!);
    const words = new Uint32Array(HEAD + one.corners.length / SKIN * POINT_WORDS), f = new Float32Array(words.buffer);
    for (let i = 0; i < one.corners.length / SKIN; i++) put(words, f, HEAD + i * POINT_WORDS, one.corners, i * SKIN);
    return { index: new Uint32Array(one.index), words };
  }
  const shapes = aboutPlace(maker).shapes / EACH * VARIANTS, all = Array.from({ length: shapes }, (_, k) => k % VARIANTS < USED[size]! ? castOf(maker, id(Math.floor(k / VARIANTS), k % VARIANTS), cells) : null);
  if (all.every(x => !x)) return bodies(maker, size, SPLITS[level + 1]!);
  const most = Math.max(...all.map(x => x?.index.length ?? 0)), sum = all.reduce((n, x) => n + (x ? x.corners.length / SKIN : 0), 0), words = new Uint32Array(HEAD + shapes * most + sum * POINT_WORDS), f = new Float32Array(words.buffer);
  words[0] = most; words[1] = shapes;
  let first = 0;
  all.forEach((x, k) => {
    if (!x) return;
    // A shape with fewer triangles ends in some without an area.
    for (let i = 0; i < most; i++) words[HEAD + k * most + i] = first + (x.index[i] ?? x.index[0]!);
    for (let i = 0; i < x.corners.length / SKIN; i++) put(words, f, HEAD + shapes * most + (first + i) * POINT_WORDS, x.corners, i * SKIN);
    first += x.corners.length / SKIN;
  });
  return { index: Uint32Array.from({ length: most }, (_, i) => i), words };
}
const keys = new Map<string, object>(), libraryOf = (p: Patch) => { const k = `${p.maker},${p.size},${p.shape},${p.hand}`; return keys.get(k) ?? keys.set(k, { maker: p.maker, size: p.size, shape: p.shape, ...p.hand !== undefined && { hand: p.hand } }).get(k)!; };
type Library = { maker: Maker; size: number; shape: number; hand?: number };
const roughly = new Map<string, Library>(), ofSize = (p: Patch): Library => { if (p.hand !== undefined) return libraryOf(p) as Library; const k = `${p.maker},${p.size}`; return roughly.get(k) ?? roughly.set(k, { maker: p.maker, size: p.size, shape: -1 }).get(k)!; };
const near = (level: 0 | 1 | 2, estimateMs: number) => ({ estimateMs, keep: `${GROUND_MAKER}.${VALLEY_MAKER}|own ${level}`, of: libraryOf, run: (q: Library) => meshes(q.maker, q.size, q.shape, level, q.hand) });
/** Off by a third of a cell. */
const cell = (level: 0 | 1 | 2) => ({ error: (p: Patch) => ({ lengthM: 0.3 * p.widthM / (CELLS[p.size]! * SHARE[level]), light: 0.01 }) });

export const groundPieces = kind({
  id: 'ground-pieces',
  under: ['body'],
  // Wherever the old ground lies, all over a world or as a place.
  wanted: s => s.spheres.some(x => x.land?.strewn || x.land?.place || hasLoad(x.land)) ? {} : null,
  fields: { reads: ['land.height'] },
  place: {
    layers: CLASSES.map(l => ({ cellM: CELL * classM(l), reachM: SEEN * classM(l) })),
    *items(ctx, cell) {
      const l = CLASSES[cell.layer ?? 0]!, d = classM(l), body = ctx.body, made = body && madeCell(body, cell, dir => ctx.fields.at('land.height', { body: body.id, dir, radiusM: body.radiusM })), maker = made?.maker;
      if (!made || !maker || !isStony(maker) || maker === 'beech wood') return;
      const w = piecesIn(maker, l, made.box), f = new Float32Array(w.buffer), wet = 0.85 * (body.land?.place?.wetRock ?? 0), over = overWater(maker, w, f, wet), blocks: Lump[][][] = USED.map(() => Array.from({ length: BLOCKS * BLOCKS }, () => []));
      for (let o = 0; o < w.length; o += PIECE) {
        const [x, y, z] = [f[o]!, f[o + 1]!, f[o + 2]!];
        if (Math.hypot(x, y) > made.wholeM || x < made.box[0] || x > made.box[2] || y < made.box[1] || y > made.box[3]) continue;
        const p = made.there(x, y, z), at = made.uv(p);
        if (at) blocks[sizeOf(w[o + 13]!)]![Math.floor(at[1] * BLOCKS) * BLOCKS + Math.floor(at[0] * BLOCKS)]!.push(lumpOf(maker, w, f, o, made.own(p), over(o)));
      }
      const { dust, dustSent } = aboutPlace(maker);
      // Bodies put down by hand, with the widest class of all.
      if (cell.layer === 0) {
        const h = handLaid(maker), g = new Float32Array(h.buffer), over = overWater(maker, h, g, wet);
        for (let o = 0; o < h.length; o += PIECE) { const p = made.there(g[o]!, g[o + 1]!, g[o + 2]!); if (!made.uv(p)) continue; const item = patch(HAND + o / PIECE, { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, { maker, size: 0, shape: -1, hand: h[o + 13]!, widthM: g[o + 3]!, seenM: SEEN * Math.max(g[o + 3]!, 1), dust: [...dustSent, dust] }, [[lumpOf(maker, h, g, o, made.own(p), over(o))]]); if (item) yield item; }
      }
      const own = castOf(maker, 0, 6) !== null;
      for (let size = 0; size < blocks.length; size++) for (const shape of own && size < ALONE ? new Set(blocks[size]!.flat().map(x => x.shape)) : [-1]) { const item = patch(shape < 0 ? size : USED.length + size * 1000 + shape, { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, { maker, size, shape, widthM: d, seenM: SEEN * d, dust: [...dustSent, dust] }, shape < 0 ? blocks[size]! : blocks[size]!.map(b => b.filter(x => x.shape === shape))); if (item) yield item; }
    },
  },
  reachM: item => item.data.reachM,
  levels: [
    { error: p => ({ lengthM: 0.1 * p.widthM, light: 0.01 }), corners: ROUGH.index.length, bytes: () => 0 },
    { error: p => ({ lengthM: 0.05 * p.widthM, light: 0.01 }), needs: { job: 'rough' }, bytes: p => bytesOf(p) },
    { ...cell(0), needs: { job: 'cut' }, bytes: () => 3e6 }, { ...cell(1), needs: { job: 'fine' }, bytes: () => 8e6 }, { ...cell(2), needs: { job: 'own' }, bytes: () => 16e6 },
  ],
  row: { fixed: { reach: 'f32', dust: 'vec4f', airless: 'f32' } },
  fixed: (p: Patch) => ({ reach: p.seenM, dust: p.dust, /** Its two rocks are soils to the old light (draw.rs, dress: `dull`). */ airless: p.maker === 'moon' ? 1 : 0 }),
  piece: { row: { fixed: { at: 'vec3f', over: 'f32', turn: 'quat', size: 'f32', shape: 'u32', half: 'vec3f', sent: 'u32', ...Object.fromEntries(Array.from({ length: ROUGH_WORDS }, (_, i) => [`far${i}`, 'u32' as const])) } }, values: (s: Lump) => ({ ...Object.fromEntries(s.rough.map((x, i) => [`far${i}`, x])), at: s.at, over: s.over, turn: s.turn, size: s.sizeM, half: s.half, shape: s.shape | Number(s.mirrored) << 15 | Math.round((s.tone + 1) * 127.5) << 16,
    sent: s.sent.reduce((a, x, c) => a | Math.round(255 * Math.sqrt(Math.min(x, 1))) << 8 * c, 0) >>> 0 }) },
  // The bodies of the level 'rough': off by a twentieth of their width. A foot goes over those smaller than a hand.
  solid: {
    estimateMs: 900, keep: `${GROUND_MAKER}.${VALLEY_MAKER}`, of: ofSize, at: (s: Lump, p: Patch) => s.sizeM < 0.12 ? null : { rows: turnedRows(s.turn, s.sizeM, s.at, s.mirrored), part: p.hand === undefined ? s.shape : 0 },
    faces: (q: Library) => {
      const { words, index } = q.hand === undefined ? bodies(q.maker, q.size, SPLITS[0]) : ballOf(q.maker, q.hand, SPLITS[0]), each = pointsOf(SPLITS[0]), n = index.length, shapes = Math.floor((words.length - HEAD) / POINT_WORDS / each), all = new Uint32Array(shapes * n);
      for (let k = 0; k < shapes; k++) for (let i = 0; i < n; i++) all[k * n + i] = index[i]! + k * each;
      return { ...facesOf({ words, index: all }, POINT_WORDS, HEAD), parts: Uint32Array.from({ length: shapes + 1 }, (_, k) => k * n) };
    },
  },
  jobs: { rough: { estimateMs: 900, keep: `${GROUND_MAKER}.${VALLEY_MAKER}|rough`, of: ofSize, run: (q: Library) => q.hand === undefined ? bodies(q.maker, q.size, SPLITS[0]) : ballOf(q.maker, q.hand, SPLITS[0]) }, /* All shapes of a size at once, timed for Mars, size 1, on a busy M3; one shape alone takes 0.2, 0.6 and 3 s. */ cut: near(0, 3000), fine: near(1, 15000), own: near(2, 70000) },
  gpu: { wgsl: `const MAKER_COLOURS = vec4u(${[1, 2, 3].map(k => `${substance(`maker colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);\nconst ROUGH_AT = array<u32, ${ROUGH.index.length}>(${[...ROUGH.index].map(i => `${i}u`).join(', ')});\nconst ROUGH_FAR = ${FAR.toFixed(3)};\n${wgsl}` },
});
function bytesOf(p: Patch): number { return MAKERS.includes(p.maker as never) || LOADS.includes(p.maker as never) || p.maker.startsWith('wide') ? 4 * aboutPlace(p.maker).shapes / EACH * VARIANTS * POINT_WORDS * pointsOf(SPLITS[0]) : 0; }

export function patch(n: number, place: { frame: string; offset: [number, number, number]; turn: Quat }, data: Omit<Patch, 'reachM'>, blocks: readonly (readonly Lump[])[]) {
  const pieces = blocks.flat(), body = REACH * data.widthM;
  if (!pieces.length) return null;
  const groups = blocks.filter(b => b.length).map((b): PieceGroup => { const at = [0, 1, 2].map(i => { const v = b.map(s => s.at[i]!); return (Math.min(...v) + Math.max(...v)) / 2; }) as unknown as V3; return { count: b.length, at, reachM: body + Math.max(...b.map(s => Math.hypot(...minus(s.at, at)))) }; });
  return { n, place, data: { ...data, reachM: body + Math.max(...pieces.map(s => Math.hypot(...s.at))) }, pieces, groups };
}
