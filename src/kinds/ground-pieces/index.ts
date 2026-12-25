/**
 * Rocks and stones of a place made by hand (src/ground): where each lies, how it came to rest, its body and its colours are the maker's own. Here they only become things
 * of the engine: patches of one size, their bodies met along the ways of a ball, so that all have the same triangles.
 */
import { kind, type PieceGroup, type Quat } from '../../engine/kind';
import { substance } from '../../engine/matter/substances';
import type { V3 } from '../../engine/matter/types';
import { worldFor } from '../../engine/fields/near';
import { cellMiddle, inCell } from '../../engine/place';
import { inFrame, standing } from '../../engine/stand';
import { ballMesh, packNormal } from '../../engine/surface/ball';
import { mat3ToQuat } from '../../core/camera';
import { EACH, GROUND_MAKER, MAKERS, PIECE, SKIN, USED, VARIANTS, aboutPlace, classM, piecesIn, skinOf, type Maker } from '../../ground/core';
import { faceOf } from '../../photometric/body/land/cube';
import wgsl from './pieces.wgsl?raw';

/** `size`: 0 to 3, of the bodies (ground/core.ts USED). `seenM`: how far from the eye pieces of this patch are drawn. */
export interface Patch { maker: Maker; size: number; widthM: number; reachM: number; seenM: number; dust: readonly [number, number, number, number] }
/** `shape`: kind times VARIANTS and the variant. `mirrored`: across its second axis. */
export interface Lump { at: V3; turn: Quat; mirrored: boolean; sizeM: number; shape: number; tone: number; half: V3; sent: V3; /** Its body roughly: how far it reaches along each of the 42 ways of the coarsest ball, over FAR, a byte each. */ rough: readonly number[] }
/** Classes of the maker's lattice that are things: 4 m to 3 cm. The finer ones, and all that is far, are bumps and colour in the pages. */
export const CLASSES = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const CELL = 128, SEEN = 450, BLOCKS = 8;
/** Triangles along an edge of the ball for each level with a body, and words a corner. */
export const SPLITS = [4, 12, 24] as const, POINT_WORDS = 5;
export const pointsOf = (n: number) => 10 * n * n + 2;
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** The farthest a body reaches from its middle, its width 1. */
const REACH = 0.75;

const FAR = 0.8, ROUGH = ballMesh(2), ROUGH_WORDS = Math.ceil(ROUGH.points.length / 4), roughs = new Map<string, readonly number[]>();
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
export function lumpOf(maker: Maker, w: Uint32Array, f: Float32Array, o: number, at: V3): Lump {
  const row = (k: number): V3 => [f[o + 4 + 3 * k]!, f[o + 5 + 3 * k]!, f[o + 6 + 3 * k]!], x = row(0), y = row(1), z = row(2), right = dot([x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], z) > 0, v = right ? y : y.map(q => -q) as unknown as V3;
  const id = w[o + 13]!;
  return { at, turn: mat3ToQuat([x[0], v[0], z[0], x[1], v[1], z[1], x[2], v[2], z[2]]), mirrored: !right, sizeM: f[o + 3]!, shape: Math.floor(id / EACH) * VARIANTS + id % VARIANTS, tone: f[o + 15]!, half: [f[o + 16]!, f[o + 17]!, f[o + 18]!], sent: [f[o + 19]!, f[o + 20]!, f[o + 21]!], rough: roughOf(maker, id) };
}
const sizeOf = (id: number) => Math.floor(id % EACH / VARIANTS);

/** All bodies of one size of a place, one after the other, each a ball of 20 n x n triangles pushed out to its skin. */
export function bodies(maker: Maker, size: number, n: number): { index: Uint32Array<ArrayBuffer>; words: Uint32Array<ArrayBuffer> } {
  const { points, index } = ballMesh(n), kinds = aboutPlace(maker).shapes / EACH, count = kinds * VARIANTS, words = new Uint32Array(count * points.length * POINT_WORDS), f = new Float32Array(words.buffer), ways = points.flat();
  for (let k = 0; k < kinds; k++) for (let v = 0; v < USED[size]!; v++) {
    const s = skinOf(maker, k * EACH + size * VARIANTS + v, ways, 1.1 / n), first = (k * VARIANTS + v) * points.length * POINT_WORDS;
    for (let i = 0; i < points.length; i++) {
      const o = first + i * POINT_WORDS, q = i * SKIN, root = (c: number) => Math.round(255 * Math.sqrt(Math.min(Math.max(s[q + 6 + c]!, 0), 1)));
      f[o] = s[q]!; f[o + 1] = s[q + 1]!; f[o + 2] = s[q + 2]!; words[o + 3] = packNormal([s[q + 3]!, s[q + 4]!, s[q + 5]!]);
      words[o + 4] = (root(0) | root(1) << 8 | root(2) << 16 | Math.round(255 * Math.min(Math.max(s[q + 9]!, 0), 1)) << 24) >>> 0;
    }
  }
  return { index, words };
}
const keys = new Map<string, object>(), libraryOf = (p: Patch) => { const k = `${p.maker},${p.size}`; return keys.get(k) ?? keys.set(k, { maker: p.maker, size: p.size }).get(k)!; };
const job = (n: number, estimateMs: number) => ({ estimateMs, keep: `${GROUND_MAKER}|${n}`, of: libraryOf, run: (q: { maker: Maker; size: number }) => bodies(q.maker, q.size, n) });
const level = (off: number) => ({ error: (p: Patch) => ({ lengthM: off * p.widthM, light: 0.01 }) });

export const groundPieces = kind({
  id: 'ground-pieces',
  under: ['body'],
  place: {
    layers: CLASSES.map(l => ({ cellM: CELL * classM(l), reachM: SEEN * classM(l) })),
    *items(ctx, cell) {
      const body = ctx.body, place = body?.land?.place, l = CLASSES[cell.layer ?? 0]!, d = classM(l);
      if (!body || !place) return;
      const { lie, level: zero } = worldFor(body.land!, body.radiusM).placed!, R = body.radiusM, middle = cellMiddle(cell, R), on = (v: V3) => [dot(v, lie.x) * R, dot(v, lie.y) * R] as const, [mx, my] = on(middle.dir);
      if (dot(middle.dir, lie.mid) <= 0 || Math.hypot(mx, my) > 0.8 * lie.reachM + middle.reachM) return;
      const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => on(inCell(cell, u!, v!))), xs = corners.map(c => c[0]), ys = corners.map(c => c[1]);
      const w = piecesIn(place.maker, l, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]), f = new Float32Array(w.buffer);
      // All patches have the axes of the place itself: over its few kilometres the ground turns by a thousandth.
      const turn = standing(lie.mid, place.heading), axes = [inFrame(turn, [1, 0, 0]), inFrame(turn, [0, 1, 0]), inFrame(turn, [0, 0, 1])] as const;
      const there = (x: number, y: number, z: number): V3 => { const up = Math.sqrt(1 - (x * x + y * y) / (R * R)), k = R + zero + z; return [0, 1, 2].map(i => (lie.mid[i]! * up + lie.x[i]! * x / R + lie.y[i]! * y / R) * k) as unknown as V3; }, origin = there(mx, my, 0);
      const n = 2 ** cell.level, blocks: Lump[][][] = USED.map(() => Array.from({ length: BLOCKS * BLOCKS }, () => []));
      for (let o = 0; o < w.length; o += PIECE) {
        const [x, y, z] = [f[o]!, f[o + 1]!, f[o + 2]!];
        if (Math.hypot(x, y) > 0.8 * lie.reachM) continue;
        const p = there(x, y, z), a = faceOf([...p]), u = (a.u + 1) / 2 * n - cell.at[1], v = (a.v + 1) / 2 * n - cell.at[2];
        if (a.face !== cell.at[0] || u < 0 || u >= 1 || v < 0 || v >= 1) continue;
        const q = minus(p, origin);
        blocks[sizeOf(w[o + 13]!)]![Math.floor(v * BLOCKS) * BLOCKS + Math.floor(u * BLOCKS)]!.push(lumpOf(place.maker, w, f, o, [dot(q, axes[0]), dot(q, axes[1]), dot(q, axes[2])]));
      }
      const { dust, dustSent } = aboutPlace(place.maker);
      for (let size = 0; size < blocks.length; size++) { const item = patch(size, { frame: cell.frame, offset: [...origin], turn }, { maker: place.maker, size, widthM: d, seenM: SEEN * d, dust: [...dustSent, dust] }, blocks[size]!); if (item) yield item; }
    },
  },
  reachM: item => item.data.reachM,
  levels: [
    { ...level(0.1), corners: ROUGH.index.length, bytes: () => 0 },
    { ...level(0.05), needs: { job: 'rough' }, bytes: (p: Patch) => bytesOf(p, 0) },
    { ...level(0.012), needs: { job: 'cut' }, bytes: (p: Patch) => bytesOf(p, 1) },
    { ...level(0.004), needs: { job: 'fine' }, bytes: (p: Patch) => bytesOf(p, 2) },
  ],
  row: { fixed: { reach: 'f32', dust: 'vec4f' } },
  fixed: (p: Patch) => ({ reach: p.seenM, dust: p.dust }),
  piece: { row: { fixed: { at: 'vec3f', turn: 'quat', size: 'f32', shape: 'u32', half: 'vec3f', sent: 'u32', ...Object.fromEntries(Array.from({ length: ROUGH_WORDS }, (_, i) => [`far${i}`, 'u32' as const])) } }, values: (s: Lump) => ({ ...Object.fromEntries(s.rough.map((x, i) => [`far${i}`, x])), at: s.at, turn: s.turn, size: s.sizeM, half: s.half, shape: s.shape | Number(s.mirrored) << 15 | Math.round((s.tone + 1) * 127.5) << 16,
    sent: s.sent.reduce((a, x, c) => a | Math.round(255 * Math.sqrt(Math.min(x, 1))) << 8 * c, 0) >>> 0 }) },
  jobs: { rough: job(SPLITS[0], 900), cut: job(SPLITS[1], 8000), fine: job(SPLITS[2], 30000) },
  gpu: { wgsl: `const MAKER_COLOURS = vec4u(${[1, 2, 3].map(k => `${substance(`maker colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);\nconst ROUGH_AT = array<u32, ${ROUGH.index.length}>(${[...ROUGH.index].map(i => `${i}u`).join(', ')});\nconst ROUGH_FAR = ${FAR.toFixed(3)};\nconst GROUND_POINTS = vec3u(${SPLITS.map(n => `${pointsOf(n)}u`).join(', ')});\n${wgsl}` },
});
function bytesOf(p: Patch, k: 0 | 1 | 2): number { return MAKERS.includes(p.maker) ? 4 * aboutPlace(p.maker).shapes / EACH * VARIANTS * POINT_WORDS * pointsOf(SPLITS[k]) : 0; }

export function patch(n: number, place: { frame: string; offset: [number, number, number]; turn: Quat }, data: Omit<Patch, 'reachM'>, blocks: readonly (readonly Lump[])[]) {
  const pieces = blocks.flat(), body = REACH * data.widthM;
  if (!pieces.length) return null;
  const groups = blocks.filter(b => b.length).map((b): PieceGroup => { const at = [0, 1, 2].map(i => { const v = b.map(s => s.at[i]!); return (Math.min(...v) + Math.max(...v)) / 2; }) as unknown as V3; return { count: b.length, at, reachM: body + Math.max(...b.map(s => Math.hypot(...minus(s.at, at)))) }; });
  return { n, place, data: { ...data, reachM: body + Math.max(...pieces.map(s => Math.hypot(...s.at))) }, pieces, groups };
}
