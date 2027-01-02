import type { Made } from '../../../makers/shared/records/things';
import { packNormal } from '../../../core/math/geometry/normal';
import { packHalf2 } from '../../../core/memory/f16';
import { patchesOf } from '../../../makers/life/flora/growth/cover';
import { type Mesh, Rand, type Vector3, cross, len, mad, scale, sub, unit } from '../../../makers/life/flora/kit';
import { FORMS, made } from '../../../makers/life/flora/herbs/slots';
import { PLANT, type PlantId } from '../../../makers/life/flora/herbs/records';
import { LIT_AT, NO_WIDER, type Stroke, STUFFS, liesOf, ordered, seenFaces, viewsOf } from '../../../engine/simulate/surface/strokes';
import { drawnAs, veinsOf } from './library';

// source: OURS, one order of strokes for all steps: a step shows the first so many of them
export const STROKES = [256, 4, 12, 32, 96] as const, STROKE_WORDS = 4, HEAD = 3, LIES_WORDS = 3, ALONE = 96;
const MEANS = HEAD + 2 * STUFFS * STROKES.length * FORMS, LIES = MEANS + STUFFS * FORMS;
export const PUTS = LIES + LIES_WORDS * STUFFS * FORMS;
export const ALL_WORDS = PUTS + FORMS * STROKES[0] * STROKE_WORDS;
// source: OURS, a picture a third wider than the plant, or the ends of its strokes would be cut off and not be counted
const ROOM = 2.75;
const CHOICE = 1536, FLOWERS_FIRST = 2;
const EVEN = [1 / 3, 1 / 3, 1 / 3] as const, ROUND = 0.7, SLIM = 400;

// source: OURS, the log of a length or a ratio in a few bits, from the least to the most that a stroke has: 1 mm to 8 m, and NO_WIDER to SLIM
export const LONG = [0.001, 8, 127] as const, THIN_BITS = [NO_WIDER, SLIM, 255] as const;
const logged = (x: number, [least, most, steps]: readonly [number, number, number]) => Math.round(steps * Math.min(1, Math.max(0, Math.log(x / least) / Math.log(most / least))));
const short = (n: Readonly<Vector3>) => { const way = packNormal(n), byte = (v: number) => Math.round((v << 16 >> 16) / 32767 * 127) & 255; return byte(way) | byte(way >>> 16) << 8; };
const point = (a: ArrayLike<number>, i: number): Vector3 => [a[3 * i]!, a[3 * i + 1]!, a[3 * i + 2]!];

function lengthwise(M: Mesh, corners: readonly [number, number, number]): Vector3 {
  const [a, b, c] = corners.map(i => M.at(i)) as [Vector3, Vector3, Vector3], [u, v, w] = corners.map(i => M.t.a[3 * i + 1]!) as [number, number, number], p = sub(b, a), q = sub(c, a), n = cross(p, q), square = n[0] ** 2 + n[1] ** 2 + n[2] ** 2;
  const way = square > 0 ? scale(mad(scale(cross(q, n), v - u), cross(n, p), w - u), 1 / square) : [0, 0, 0] as Vector3;
  return len(way) > 1e-6 ? unit(way) : unit(len(p) > len(q) ? p : mad(q, [1e-9, 0, 0], 1));
}

type Candidate = Stroke & { readonly four: readonly number[] };
interface Leaf { readonly slender: number; readonly longestM: number; readonly round: boolean; readonly middle: Vector3; readonly face: number; readonly areaM2: number }

function leavesOf(M: Mesh): Leaf[] {
  const out: Leaf[] = [];
  for (const patches of patchesOf(M).values()) for (const patch of patches) {
    const areas = patch.faces.map(face => { const [a, b, c] = [0, 1, 2].map(k => M.at(M.f.a[3 * face + k]!)) as [Vector3, Vector3, Vector3]; return len(cross(sub(b, a), sub(c, a))) / 2; }), all = areas.reduce((x, y) => x + y, 0);
    // source: OURS, a skin whose sides look every way is a stalk or a bud, not a sheet
    const way = patch.faces.reduce((sum, face, i) => mad(sum, unit(point(M.q.a, M.f.a[3 * face]!)), areas[i]!), [0, 0, 0] as Vector3), round = len(way) < 0.35 * all;
    // source: OURS, a stalk shows a third of its skin as its width, a leaf the whole of its sheet
    const slender = Math.min(SLIM, Math.max(ROUND, patch.slender * (round ? Math.PI : 1))), longM = Math.sqrt(slender * all * (round ? 1 / Math.PI : 1));
    const near = patch.faces.reduce((best, face) => len(sub(M.at(M.f.a[3 * face]!), patch.middle)) < len(sub(M.at(M.f.a[3 * best]!), patch.middle)) ? face : best, patch.faces[0]!);
    const leaf: Leaf = { slender, longestM: longM, round, middle: patch.middle, face: near, areaM2: all * (round ? 1 / Math.PI : 1) };
    for (const face of patch.faces) out[face] = leaf;
  }
  return out;
}

const blooms = (name: string) => /petal|skin/.test(name);
export function strokes(id: PlantId, measuredToM = 0): Made & { readonly errorsM: readonly number[] } {
  const [count] = STROKES, words = new Uint32Array(ALL_WORDS), floats = new Float32Array(words.buffer), bytes = new Uint8Array(words.buffer);
  words.set([count, STROKES.length]);
  const errorsM = STROKES.map(() => 0);
  const names = PLANT[id].slots.map(s => s.name), first = Array.from({ length: STUFFS }, (_, k) => names.length > 1 && blooms(names[k] ?? '') ? FLOWERS_FIRST : 1);
  for (let form = 0; form < FORMS; form++) {
    const grown = made(id, form, 1), { mesh: M, four } = drawnAs(id, grown), p = Float32Array.from(M.p.get()), f = Uint32Array.from(M.f.get()), leaves = leavesOf(M), R = new Rand(form * 53 + 7);
    words[2]! |= veinsOf(id, grown.paints);
    const stuffOf = (corner: number) => Math.min(STUFFS - 1, Math.round(255 * four(corner)[0]!)), whole = { p, f, stuff: Uint8Array.from({ length: M.nt }, (_, face) => stuffOf(f[3 * face]!)), lit: new Float32Array(3 * LIT_AT.length * M.nt) };
    for (let face = 0; face < M.nt; face++) LIT_AT.forEach((parts, at) => whole.lit.set(unit([0, 1, 2].reduce((n, c) => mad(n, point(M.q.a, f[3 * face + c]!), parts[c]!), [0, 0, 1e-6] as Vector3)), 3 * (LIT_AT.length * face + at)));
    const lies = liesOf(whole);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3]!, p[i]!); hi[i % 3] = Math.max(hi[i % 3]!, p[i]!); }
    const middle: Vector3 = [0, 0, (lo[2]! + hi[2]!) / 2], widthM = ROOM * Math.max((hi[2]! - lo[2]!) / 2, Math.hypot(Math.max(-lo[0]!, hi[0]!), Math.max(-lo[1]!, hi[1]!)), 1e-3);
    const faces = seenFaces(whole, viewsOf(middle, widthM)), all: Candidate[] = [], taken = new Set<Leaf>();
    const fourAt = (face: number, parts: readonly number[]) => [0, 1, 2, 3].map(k => [0, 1, 2].reduce((sum, i) => sum + parts[i]! * four(f[3 * face + i]!)[k]!, 0));
    const put = (face: number, at: Vector3, parts: readonly number[], longestM: number, areaM2: number) => {
      const corners = [f[3 * face]!, f[3 * face + 1]!, f[3 * face + 2]!] as const, { slender, round } = leaves[face]!, along = lengthwise(M, corners), n = unit(corners.reduce((sum, c, k) => mad(sum, point(M.q.a, c), parts[k]!), [0, 0, 1e-6] as Vector3)), [a, b, c] = corners.map(i => M.at(i)) as [Vector3, Vector3, Vector3], sheet = cross(sub(b, a), sub(c, a)), side = cross(sheet, along), way = len(side) > 1e-12 ? unit(cross(along, unit(side))) : unit(cross(along, [along[1], along[2], along[0]]));
      all.push({ at, along, faces: n[0] * way[0] + n[1] * way[1] + n[2] * way[2] < 0 ? scale(way, -1) : way, lit: n, slender, longestM, round, stuff: whole.stuff[face]!, share: areaM2, four: fourAt(face, parts) });
    };
    const pixels = faces.flatMap(shown => Array.from(shown).filter(face => face >= 0 && leaves[face]));
    for (let i = 0; i < CHOICE && pixels.length; i++) {
      const face = pixels[Math.floor(R.u() * pixels.length)]!, leaf = leaves[face]!;
      // source: OURS, a petal is one stroke with its whole length, and a leaf or a stalk is several
      if (blooms(names[whole.stuff[face]!] ?? '') && !leaf.round) { if (!taken.has(leaf)) { taken.add(leaf); put(leaf.face, leaf.middle, EVEN, 1.1 * leaf.longestM, leaf.areaM2); } continue; }
      const u = Math.sqrt(R.u()), v = R.u(), parts = [1 - u, u * (1 - v), u * v];
      put(face, [0, 1, 2].reduce((sum, k) => mad(sum, M.at(f[3 * face + k]!), parts[k]!), [0, 0, 0] as Vector3), parts, 0.6 * leaf.longestM, leaf.areaM2);
    }
    // source: OURS, the mean colour of what shows of each stuff, for the steps whose strokes are too few to hold it by themselves
    const means = Array.from({ length: STUFFS }, () => [0, 0, 0, 0, 0]);
    for (const face of pixels) { const sum = means[whole.stuff[face]!]!; fourAt(face, EVEN).forEach((x, k) => { sum[k]! += x; }); sum[4]!++; }
    means.forEach((sum, k) => { for (let c = 0; c < 4; c++) bytes[4 * (MEANS + form * STUFFS + k) + c] = Math.round(255 * Math.min(1, sum[c]! / Math.max(1, sum[4]!))); });
    // source: OURS, a leaf far smaller than is usual among its like has a smaller stroke, and by that more of them, but one that stands for its neighbours too
    lies.forEach((all, k) => all.forEach((x, c) => { bytes[4 * (LIES + LIES_WORDS * (form * STUFFS + k)) + c] = Math.round(127.5 + 127.5 * x); }));
    const usual = Array.from({ length: STUFFS }, (_, k) => { const like = all.filter(s => s.stuff === k); return like.reduce((sum, s) => sum + s.share, 0) / Math.max(1, like.length); }), shared = all.map(s => ({ ...s, share: Math.min(1, Math.max(0.4, s.share / Math.max(1e-12, usual[s.stuff]!))) }));
    const { order, areaM2, errorM, leans } = ordered(whole, faces, shared, count, STROKES, first, middle, widthM, ALONE, lies, measuredToM, usual);
    leans.forEach((both, k) => both.forEach((x, c) => { bytes[4 * (LIES + LIES_WORDS * (form * STUFFS + k)) + 6 + c] = Math.round(127.5 + 127.5 * Math.min(1, Math.max(-1, c < 2 ? Math.log2(x) / 4 : x))); }));
    errorM.forEach((m, i) => { errorsM[i] = Math.max(errorsM[i]!, m); });
    floats.set(areaM2.flat(), HEAD + form * STROKES.length * 2 * STUFFS);
    order.forEach((from, to) => {
      const { at, along, slender, longestM, round, share, lit, stuff, four: colour } = shared[from]!, o = PUTS + (form * count + to) * STROKE_WORDS;
      words.set([packHalf2(at[0], at[1]), (packHalf2(at[2], 0) & 0xffff | logged(slender, THIN_BITS) << 16 | logged(longestM, LONG) << 24 | Number(round) << 31) >>> 0, (short(along) | short(lit) << 16) >>> 0], o);
      colour.forEach((x, k) => { bytes[4 * (o + 3) + k] = k ? Math.round(255 * Math.min(1, Math.max(0, x))) : stuff | Math.round(63 * share) << 2; });
    });
  }
  return { index: new Uint32Array(0), words, corners: 6 * count, errorsM };
}
