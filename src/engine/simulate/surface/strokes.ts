import { type Vector3, cross, unit } from '../../../core/math/vec';
import { herbEven } from './skin.twin';
import { compareViews, projection, sideFor } from './measure';

export interface Stroke { readonly at: Vector3; readonly along: Vector3; readonly faces: Vector3; readonly slender: number; readonly longestM: number; readonly round: boolean; readonly stuff: number; readonly share: number; readonly lit: Vector3 }
export interface Whole { readonly p: Float32Array; readonly f: Uint32Array; readonly stuff: Uint8Array; readonly lit: Float32Array }
export const LIT_AT: readonly (readonly [number, number, number])[] = [[2 / 3, 1 / 6, 1 / 6], [1 / 6, 2 / 3, 1 / 6], [1 / 6, 1 / 6, 2 / 3], [1 / 3, 1 / 3, 1 / 3]];
export interface Ordered { readonly order: readonly number[]; readonly areaM2: readonly (readonly number[])[]; readonly errorM: readonly number[]; readonly leans: readonly (readonly [even: number, stalk: number, low: number, high: number])[] }
interface View { readonly seen: ReturnType<typeof projection>; readonly turn: (p: Readonly<Vector3>) => Vector3; readonly eye: Vector3; readonly axis: number; readonly middle: Vector3 }

// source: ESTIMATE, the sine of the height that an eye stands over a small plant it sees from the side: 1.6 m high at 11 m
const RISE = 0.15;
const SIDES = 8, SIDE = 208, GRIDS = [26, 13, 6] as const, ROUNDS = 5, WHOLE_CHOICE = 32, SOME = 96;
// source: ESTIMATE, the least length of a stroke beside its width: one that stands for many short leaves is wide, not taller than they are
export const NO_WIDER = 0.7;
export const STUFFS = 4;
// source: MEASURED on twelve kinds of tree (1 January 2027), sprays that cover half of their place look as even as the leaves they stand for; strokes that stand for many leaves are laid the same way
export const STROKE_SHARE = 0.5;
// source: Ramamoorthi and Hanrahan (2001), what a dull skin sends in any light is held within a hundredth by its normals up to the second order: here the mean normal and the mean of its products
const ORDERS = 9;
// source: ESTIMATE, how much the ways that the skins lie count beside where they stand, and the least share of the cover that has a stroke of its own from the first step on
const LIES = 12, OWN_STROKE = 0.02;
const orders = ([x, y, z]: Readonly<Vector3>) => [x, y, z, x * x - 1 / 3, y * y - 1 / 3, z * z - 1 / 3, x * y * Math.SQRT2, y * z * Math.SQRT2, z * x * Math.SQRT2] as const;
export type Lies = readonly [xx: number, yy: number, zz: number, xy: number, yz: number, zx: number];
const spanned = ([xx, yy, zz, xy, yz, zx]: Lies, [x, y, z]: Readonly<Vector3>) => Math.sqrt(Math.max(0, xx * x * x + yy * y * y + zz * z * z + 2 * (xy * x * y + yz * y * z + zx * z * x)));
export function liesOf(whole: Whole): Lies[] {
  const sums = Array.from({ length: STUFFS }, () => [1e-9 / 3, 1e-9 / 3, 1e-9 / 3, 0, 0, 0, 1e-9]);
  for (let face = 0; face < whole.stuff.length; face++) {
    const [a, b, c] = [0, 1, 2].map(k => { const at = 3 * whole.f[3 * face + k]!; return [whole.p[at]!, whole.p[at + 1]!, whole.p[at + 2]!] as Vector3; }) as [Vector3, Vector3, Vector3];
    const area = Math.hypot(...cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]])), sum = sums[whole.stuff[face]!]!;
    for (let at = 0; at < LIT_AT.length; at++) { const o = 3 * (LIT_AT.length * face + at), nx = whole.lit[o]!, ny = whole.lit[o + 1]!, nz = whole.lit[o + 2]!; [nx * nx, ny * ny, nz * nz, nx * ny, ny * nz, nz * nx, 1].forEach((v, k) => { sum[k]! += area * v; }); }
  }
  return sums.map(([xx, yy, zz, xy, yz, zx, all]) => [xx! / all!, yy! / all!, zz! / all!, xy! / all!, yz! / all!, zx! / all!]);
}

// source: shaders/flora.wgsl flora_leaf, the same four corners about their middle; a round stroke turns to the eye
// source: Heitz, Dupuy, Crassin and Dachsbacher (2015), the SGGX microflake distribution: a stroke of few stands for many leaves, turns to the eye and covers as much as their even skin shows that way
function strokeCorners(out: Float32Array, o: number, { at, along: l, faces: n, slender: most, longestM, round: stalk }: Stroke, alone: number, eye: Vector3, lies?: Lies): void {
  const round = stalk || !!lies, areaM2 = lies ? alone * Math.sqrt(3) * Math.max(0.05, spanned(lies, eye)) : alone;
  const slender = Math.min(most, Math.max(NO_WIDER, longestM ** 2 / (2 * areaM2))), long = Math.sqrt(2 * slender * areaM2);
  let [a0, a1, a2] = round ? eye : n, x = a1 * l[2] - a2 * l[1], y = a2 * l[0] - a0 * l[2], z = a0 * l[1] - a1 * l[0], wide = Math.hypot(x, y, z);
  if (wide <= 1e-3) { [a0, a1, a2] = n; x = a1 * l[2] - a2 * l[1]; y = a2 * l[0] - a0 * l[2]; z = a0 * l[1] - a1 * l[0]; wide = 1; }
  x /= wide; y /= wide; z /= wide;
  const ux = round ? l[1] * z - l[2] * y : n[0], uy = round ? l[2] * x - l[0] * z : n[1], uz = round ? l[0] * y - l[1] * x : n[2], up = 0.24 / slender * long, side = 0.5 / slender * long;
  for (let k = 0; k < 4; k++) {
    const kite = k & 1, t = long * ((kite ? 0.4 : k / 2) - 0.5), f = kite ? up : 0, s = kite ? (k === 1 ? side : -side) : 0, c = o + 3 * k;
    out[c] = at[0] + ux * f + x * s + l[0] * t; out[c + 1] = at[1] + uy * f + y * s + l[1] * t; out[c + 2] = at[2] + uz * f + z * s + l[2] * t;
  }
}
const KITE = [0, 1, 2, 0, 3, 2] as const;

export function viewsOf(middle: Vector3, widthM: number, side = SIDE, height = RISE): View[] {
  return Array.from({ length: SIDES + 1 }, (_, view): View => {
    const above = view === SIDES, a = above ? 0 : 2 * Math.PI * view / SIDES, c = Math.cos(a), s = Math.sin(a), rise = above ? 0 : height, low = Math.sqrt(1 - rise * rise), turn = ([x, y, z]: Readonly<Vector3>): Vector3 => { const out = c * x - s * y; return [low * out + rise * z, s * x + c * y, low * z - rise * out]; };
    return { seen: projection(side, turn(middle), widthM, above ? 2 : 0, 'faces'), turn, eye: above ? [0, 0, 1] : [low * c, -low * s, rise], axis: above ? 2 : 0, middle: turn(middle) };
  });
}
function draw({ seen, turn }: View, p: Float32Array, f: Uint32Array, share = 1): Int32Array {
  const turned = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) turned.set(turn([p[i]!, p[i + 1]!, p[i + 2]!]), i);
  seen.draw({ p: turned, f, share });
  return seen.faces!;
}
const toward = (all: ArrayLike<number>, i: number, eye: Readonly<Vector3>): Vector3 => { const n: Vector3 = [all[3 * i]!, all[3 * i + 1]!, all[3 * i + 2]!]; return n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2] < 0 ? [-n[0], -n[1], -n[2]] : n; };
export const seenFaces = (whole: Whole, views: readonly View[]): Int32Array[] => views.map(view => draw(view, whole.p, whole.f));

// source: OURS, places spread over the two halves of a stroke, by its corners
const PLACES = Array.from({ length: 24 }, (_, i) => { const u = Math.sqrt((i + 0.5) / 24), v = 0.618034 * i % 1, root = 1 - u, wide = u * (1 - v); return [(i % 2 ? 1 : -1) * wide, -root - 0.2 * wide + u * v] as const; });
const LEAST_LEAN = 1 / 16, MOST_LEAN = 16;
function solved(of: (x: number) => number, want: number, low: number, high: number): number {
  for (let i = 0; i < 12; i++) { const mid = (low + high) / 2; if (of(mid) < want) low = mid; else high = mid; }
  return (low + high) / 2;
}
const LEANS = Array.from({ length: 17 }, (_, i) => LEAST_LEAN * 2 ** (i / 2)), RISES = [-0.5, -0.25, 0, 0.25, 0.5];
// source: OURS, flat flowers turn from their undersides to their faces while the eye rises by some ten degrees, so their light is kept as it is seen from the side and from above, by the sine of the height of the eye
export const EYES_AT = [0.05, 0.25] as const;
interface Turned { readonly eyes: readonly Vector3[]; readonly toEye: number; readonly toSky: number }
function turnedTo(whole: Whole, middle: Vector3, widthM: number): Turned[][] {
  const all = EYES_AT.map(height => {
    const views = viewsOf(middle, widthM, SIDE, height).slice(0, SIDES), sums = Array.from({ length: STUFFS }, () => [0, 0, 0]);
    seenFaces(whole, views).forEach((shown, view) => { const { eye } = views[view]!; for (let i = 0; i < shown.length; i++) if (shown[i]! >= 0) { const n = toward(whole.lit, LIT_AT.length * shown[i]! + i % LIT_AT.length, eye), sum = sums[whole.stuff[shown[i]!]!]!; sum[0]! += n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2]; sum[1]! += n[2]; sum[2]!++; } });
    return { eyes: views.map(({ eye }) => eye), sums };
  });
  return Array.from({ length: STUFFS }, (_, k) => all.map(({ eyes, sums }) => ({ eyes, toEye: sums[k]![0]! / Math.max(1, sums[k]![2]!), toSky: sums[k]![1]! / Math.max(1, sums[k]![2]!) })));
}
function leanOf(strokes: readonly Stroke[], [xx, yy, zz, xy, yz, zx]: Lies, eyes: readonly Vector3[], want: number, turned: readonly Turned[]): readonly [even: number, stalk: number, low: number, high: number] {
  const some = strokes.filter((_, i) => i % Math.max(1, Math.floor(strokes.length / 12)) === 0), stalks = some.filter(s => s.round), even = [xx, yy, zz], off = [xy, yz, zx];
  const seen = (all: readonly Stroke[], eyes: readonly Vector3[]) => all.flatMap(({ along }) => eyes.flatMap(eye => { const across = cross(eye, along), l = Math.hypot(...across); return l > 1e-2 ? [{ eye, side: across.map(x => x / l), across: l }] : []; }));
  const few = seen(stalks, eyes), heights = turned.map(one => ({ ...one, many: seen(some, one.eyes) }));
  const ofStalk = (lean: number) => few.reduce((sum, { across }) => sum + across * PLACES.reduce((a, [x]) => a + lean / Math.hypot(lean, x), 0), 0) / Math.max(1, few.length * PLACES.length);
  const fitted = (lean: number) => heights.map(({ many, toEye, toSky }) => {
    const shown = many.flatMap(({ eye, side }) => PLACES.map(put => ({ eye, n: herbEven(even, off, eye, side, put, lean) as Vector3 })));
    const far = (rises: number) => { let e = 0, u = 0; for (const { eye, n: [x, y, z] } of shown) { const up = z + rises * (1 - eye[2] ** 2), long = Math.hypot(x, y, up) || 1; e += (x * eye[0] + y * eye[1] + up * eye[2]) / long; u += up / long; } return Math.hypot(e / Math.max(1, shown.length) - toEye, u / Math.max(1, shown.length) - toSky); };
    const nearest = (all: readonly number[]) => all.reduce((a, rises) => { const off = far(rises); return off < a.off ? { rises, off } : a; }, { rises: 0, off: Infinity });
    const around = (from: number) => Array.from({ length: 7 }, (_, i) => from + (i - 3) / 16);
    return nearest(around(nearest(RISES).rises));
  });
  let best = 0.5, low = 0, high = 0, least = Infinity;
  // source: OURS, an even skin seen along its sheets turns away again as it leans more, so the nearest of all is sought and not the one between two
  if (some.length && want) for (const lean of LEANS) { const [a, b] = fitted(lean) as [{ rises: number; off: number }, { rises: number; off: number }], off = Math.hypot(a.off, b.off); if (off < least) { least = off; best = lean; low = a.rises; high = b.rises; } }
  return [best, few.length && want ? 2 ** solved(x => ofStalk(2 ** x), want, Math.log2(LEAST_LEAN), Math.log2(MOST_LEAN)) : 0.42, low, high];
}

// source: Chen, Welling and Smola (2010), herding: the next sample is the one that the target has most and the samples so far have least; here the target is what shows of the whole from eight sides and from above, each stuff for itself
export function ordered(whole: Whole, faces: readonly Int32Array[], strokes: readonly Stroke[], count: number, steps: readonly number[], first: readonly number[], middle: Vector3, widthM: number, few: number, lies: readonly Lies[], measuredToM: number, leafM2: readonly number[]): Ordered {
  const views = viewsOf(middle, widthM), coverPx = new Float64Array(STUFFS), facesEye = new Float64Array(STUFFS), sidePx = new Float64Array(2 * STUFFS), lay = faces.map(() => new Float64Array(STUFFS * ORDERS)), wants = faces.map((shown, view) => {
    const { eye } = views[view]!;
    const grids = GRIDS.map(n => new Float64Array(STUFFS * n * n));
    let all = 0;
    for (let i = 0; i < shown.length; i++) if (shown[i]! >= 0) {
      const stuff = whole.stuff[shown[i]!]!;
      all += first[stuff]!;
      coverPx[stuff]!++;
      sidePx[stuff + (view === SIDES ? STUFFS : 0)]!++;
      const n = toward(whole.lit, LIT_AT.length * shown[i]! + i % LIT_AT.length, eye);
      facesEye[stuff]! += n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2];
      orders(n).forEach((x, k) => { lay[view]![stuff * ORDERS + k]! += x * first[stuff]!; });
      GRIDS.forEach((n, g) => { grids[g]![stuff * n * n + Math.floor(Math.floor(i / SIDE) * n / SIDE) * n + Math.floor(i % SIDE * n / SIDE)]! += first[stuff]!; });
    }
    for (const grid of grids) for (let c = 0; c < grid.length; c++) grid[c]! /= Math.max(1, all);
    lay[view]!.forEach((x, k) => { lay[view]![k] = x / Math.max(1, all); });
    return grids;
  });
  // source: Lambert (1760), a sheet covers by the cosine of its lean, a half in the mean over all ways
  const covers = strokes.map(({ faces: n, round, share }) => views.map(({ eye }) => (round ? 1 : 2 * Math.abs(n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2])) * share));
  // source: OURS, a stalk shows the half of its skin that is towards the eye
  const lie = strokes.map(({ along, round, lit }) => Float64Array.from(views.flatMap(({ eye }) => {
    if (!round) return orders(toward(lit, 0, eye));
    const across = cross(along, eye);
    if (Math.hypot(...across) < 1e-3) return orders(eye);
    const side = unit(across), out = cross(side, along), a = orders(out), b = orders(side);
    return a.map((x, k) => k < 3 ? Math.PI / 4 * x : (2 * x + b[k]!) / 3);
  })));
  const cells = strokes.map(({ at, stuff }) => Int32Array.from(views.flatMap(({ turn, axis, middle: m }) => {
    const p = turn(at), x = (axis + 1) % 3, y = (axis + 2) % 3;
    return GRIDS.map(n => { const cell = (k: number) => Math.min(n - 1, Math.max(0, Math.floor(n * (0.5 + (p[k]! - m[k]!) / widthM)))); return stuff * n * n + cell(y) * n + cell(x); });
  })));
  const V = views.length, G = GRIDS.length, EACH = ORDERS + G, stuffs = Uint8Array.from(strokes, s => s.stuff), sees = Float64Array.from(covers.flat());
  // source: OURS, each stroke as the places in one table that it fills and how much: nine ways of lying and three grids for each view
  const starts = GRIDS.map((_, g) => STUFFS * (ORDERS + GRIDS.slice(0, g).reduce((a, n) => a + n * n, 0))), room = STUFFS * (ORDERS + GRIDS.reduce((a, n) => a + n * n, 0)), want = new Float64Array(V * room), had = new Float64Array(V * room), put = new Int32Array(strokes.length * V * EACH), much = new Float64Array(put.length);
  for (let v = 0; v < V; v++) { want.set(lay[v]!, v * room); wants[v]!.forEach((grid, g) => want.set(grid, v * room + starts[g]!)); }
  strokes.forEach(({ stuff }, i) => { for (let v = 0; v < V; v++) {
    const o = (i * V + v) * EACH;
    for (let n = 0; n < ORDERS; n++) { put[o + n] = v * room + stuff * ORDERS + n; much[o + n] = lie[i]![v * ORDERS + n]!; }
    for (let g = 0; g < G; g++) { put[o + ORDERS + g] = v * room + starts[g]! + cells[i]![v * G + g]!; much[o + ORDERS + g] = 1; }
  } });
  const counts = Float64Array.from({ length: EACH }, (_, n) => n < ORDERS ? LIES : GRIDS[n - ORDERS]!);
  const gainOf = (i: number) => {
    let gain = 0;
    for (let v = 0; v < V; v++) {
      const o = (i * V + v) * EACH;
      let sum = 0;
      for (let n = 0; n < EACH; n++) { const at = put[o + n]!; sum += counts[n]! * much[o + n]! * (want[at]! - had[at]! / filled[v]!); }
      gain += sum * sees[i * V + v]!;
    }
    return gain;
  };
  const sumPx = coverPx.reduce((a, b) => a + b, 0), firsts = Array.from(coverPx.keys()).filter(k => coverPx[k]! > OWN_STROKE * sumPx && strokes.some(s => s.stuff === k)).sort((a, b) => coverPx[b]! - coverPx[a]!), free = new Uint8Array(strokes.length).fill(1), order: number[] = [], filled = new Float64Array(V).fill(1);
  // source: Mirzasoleiman and others (2015), lazier than lazy greedy: when many are taken, the best of some is as good as the best of all; here all for the first strokes, which every step shows
  const many = Math.min(count, strokes.length);
  for (let k = 0; k < many; k++) {
    const pace = k < WHOLE_CHOICE ? 1 : Math.max(1, Math.floor(strokes.length / SOME));
    let best = -1, most = -Infinity;
    for (let from = k % pace; best < 0 && from < k % pace + pace; from++) for (let i = from % pace; i < strokes.length; i += pace) if (free[i] && (k >= firsts.length || stuffs[i] === firsts[k])) {
      const gain = gainOf(i);
      if (gain > most) { most = gain; best = i; }
    }
    if (best < 0) break;
    free[best] = 0;
    order.push(best);
    for (let v = 0; v < V; v++) { const o = (best * V + v) * EACH; for (let n = 0; n < EACH; n++) had[put[o + n]!]! += much[o + n]! * sees[best * V + v]!; }
    for (let v = 0; v < V; v++) filled[v]! += sees[best * V + v]!;
  }
  const drawn = (n: number, areaM2: readonly number[], views: readonly View[]) => {
    const f = Uint32Array.from({ length: 6 * n }, (_, i) => 4 * Math.floor(i / 6) + KITE[i % 6]!);
    for (const view of views) {
      const p = new Float32Array(12 * n), from = view.eye[2] === 1 ? STUFFS : 0;
      for (let k = 0; k < n; k++) { const one = strokes[order[k]!]!; strokeCorners(p, 12 * k, one, one.share * areaM2[one.stuff + from]!, view.eye, n < few ? lies[one.stuff] : undefined); }
      view.seen.clear();
      draw(view, p, f, n < few ? STROKE_SHARE : 1);
    }
    return views.map(view => view.seen);
  };
  const TWO = 2 * STUFFS, coverOf = (n: number, areaM2: readonly number[]) => {
    const px = new Float64Array(TWO);
    drawn(n, areaM2, views).forEach(({ faces }, view) => { const shown = faces!, top = view === SIDES ? STUFFS : 0; for (let i = 0; i < shown.length; i++) if (shown[i]! >= 0) px[stuffs[order[shown[i]! >> 1]!]! + top]!++; });
    return px;
  };
  const areaM2 = steps.map(asked => {
    const n = Math.min(asked, order.length), some = new Float64Array(STUFFS);
    for (let i = 0; i < n; i++) some[strokes[order[i]!]!.stuff]!++;
    // source: OURS, a stuff that has no stroke yet leaves its cover to those that have, flowers to flowers and leaves to leaves, for the one are bright and the other are not
    // source: OURS, a low bed shows far less of itself from the side than from above, so each has its own size of stroke
    const share = (px: Float64Array) => { const sum = (of: (k: number) => boolean) => px.reduce((a, x, k) => a + (of(k) ? x : 0), 0), all = sum(() => true), alike = (a: number) => (b: number) => first[a] === first[b], given = px.map((x, k) => { const has = sum(b => alike(k)(b) && some[b]! > 0); return has ? x * sum(alike(k)) / has : x; }), told = given.reduce((a, x, k) => a + (some[k] ? x : 0), 0); return given.map(x => told ? x * all / told : x); };
    const want = [...share(sidePx.slice(0, STUFFS)), ...share(sidePx.slice(STUFFS))];
    let area = want.map((px, k) => 3 * (widthM / SIDE) ** 2 * px / (k < STUFFS ? SIDES : 1) / Math.max(1, some[k % STUFFS]!) + 1e-12).map(a => n < few ? a / STROKE_SHARE : a);
    for (let round = 0; round < ROUNDS && n; round++) {
      const got = coverOf(n, area);
      area = area.map((a, k) => want[k] && some[k % STUFFS] ? a * Math.min(3, Math.max(1 / 3, want[k]! / Math.max(1, got[k]!))) : a);
    }
    return area;
  });
  const turned = turnedTo(whole, middle, widthM), leans = lies.map((one, stuff) => leanOf(strokes.filter(s => s.stuff === stuff), one, views.map(({ eye }) => eye), facesEye[stuff]! / Math.max(1, coverPx[stuff]!), turned[stuff]!));
  if (!measuredToM) return { order, areaM2, errorM: [], leans };
  // source: OURS, by the same measure as a mesh beside the full one; their light is held by the normals and not by the lean of the kite, so only shape and cover are told here
  const px = sideFor(widthM, measuredToM), plain = ({ seen }: View) => { const { area, depth } = seen.sum(); return { area, flux: area, depth: depth.slice() }; }, all = viewsOf(middle, widthM, px), three = [0, SIDES / 4, SIDES].map(view => all[view]!);
  for (const view of three) draw(view, whole.p, whole.f);
  const full = three.map(plain), errorM = steps.map((asked, i) => { drawn(Math.min(asked, order.length), areaM2[i]!, three); const { projectedM, appearanceM } = compareViews(three.map((view, k) => [full[k]!, plain(view)] as const), widthM / px); return Math.max(projectedM, appearanceM); });
  // source: OURS, a stroke that stands for several leaves is off by half of what its side is more than theirs, as a spray of a tree is (life/tree/detail.ts swellM), and of its place it fills its share
  const swellM = (i: number) => Math.max(0, ...lies.map((_, k) => coverPx[k]! > OWN_STROKE * sumPx ? (Math.sqrt(Math.max(areaM2[i]![k]!, areaM2[i]![k + STUFFS]!) * (steps[i]! < few ? STROKE_SHARE : 1)) - Math.sqrt(leafM2[k]!)) / 2 : 0));
  return { order, areaM2, errorM: errorM.map((m, i) => Math.max(m, swellM(i))), leans };
}
