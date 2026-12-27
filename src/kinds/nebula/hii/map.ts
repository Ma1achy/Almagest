/**
 * Front map of one H II region as the march reads it, and the ray integral
 * through it (CPU twin of the coming WGSL; DESIGN.md in bakeoff/nebulae).
 *
 * The map holds filtered geometry only. The emissivity is worked out from the
 * filtered geometry at each lookup, so a direction emits exactly the photons
 * it absorbs at any map level, any softening and any wind hollow.
 */
import { octEncode, octWrap, shellDepth, shellVolume, type FrontMap } from '../../../makers/galaxy/physics/nebular/front';

/** Channels of a map texel (two rgba16float texels on the GPU). */
export const HiiChannel = { lnR: 0, spread2: 1, K: 2, absorbed: 3, w: 4, lnSwept: 5, wall: 6, closed: 7 } as const;
export const HII_CHANNELS = 8;
export interface HiiLevel { n: number; data: Float32Array }
export interface HiiMap { levels: HiiLevel[]; meanR: number; maxR: number; qH: number }

/**
 * Map levels: solid-angle weighted means. spread2 is the variance of ln R that
 * each texel has averaged away (0 at level 0), never the slope between texels:
 * filtering widens the front only by detail that is really lost.
 */
export function packFrontMap(m: FrontMap): HiiMap {
  const levels: HiiLevel[] = [];
  let n = m.n, solid = Float64Array.from(m.solid);
  let data = new Float32Array(n * n * HII_CHANNELS), maxR = 0;
  for (let t = 0; t < n * n; t++) {
    // Relative to the mean radius, so half floats keep 1 part in 2000 of R.
    const l = Math.log(m.R[t]! / m.meanR);
    maxR = Math.max(maxR, m.R[t]!);
    data.set([l, 0, m.K[t]!, m.absorbed[t]!, m.w[t]!, Math.log(m.swept[t]! + 1e15), m.wall[t]! / m.R[t]!, m.closed[t]!], t * HII_CHANNELS);
  }
  for (;;) {
    levels.push({ n, data });
    if (n <= 2) return { levels, meanR: m.meanR, maxR, qH: m.qH };
    const h = n >> 1, next = new Float32Array(h * h * HII_CHANNELS), ns = new Float64Array(h * h);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) ns[(i >> 1) + h * (j >> 1)]! += solid[i + n * j]!;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const s = i + n * j, o = (i >> 1) + h * (j >> 1), w = solid[s]! / ns[o]!;
      const l = data[s * HII_CHANNELS]!;
      for (let c = 0; c < HII_CHANNELS; c++) next[o * HII_CHANNELS + c]! += w * (data[s * HII_CHANNELS + c]! + (c === 1 ? l * l : 0));
    }
    for (let o = 0; o < h * h; o++) next[o * HII_CHANNELS + 1] = Math.max(0, next[o * HII_CHANNELS + 1]! - next[o * HII_CHANNELS]! ** 2);
    n = h; data = next; solid = ns;
  }
}

function bilinear(lv: HiiLevel, u: number, v: number, out: Float64Array, scale: number) {
  const n = lv.n, x = u * n - 0.5, y = v * n - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
  for (let q = 0; q < 4; q++) {
    const dx = q & 1, dy = q >> 1, w = (dx ? a : 1 - a) * (dy ? b : 1 - b) * scale;
    if (w === 0) continue;
    const [p, r] = octWrap(i + dx, j + dy, n), o = (p + n * r) * HII_CHANNELS;
    for (let c = 0; c < HII_CHANNELS; c++) out[c]! += w * lv.data[o + c]!;
  }
}
/** Angular width of a texel at level 0, radians (mean). */
export const hiiTexel = (m: HiiMap) => Math.sqrt(4 * Math.PI) / m.levels[0]!.n;
/** The map toward `dir`, averaged over `angle` radians. */
export function sampleHii(m: HiiMap, dir: readonly number[], angle: number, out = new Float64Array(HII_CHANNELS)) {
  out.fill(0);
  const [u, v] = octEncode(dir);
  const lod = Math.min(m.levels.length - 1, Math.max(0, Math.log2(Math.max(angle / hiiTexel(m), 1e-9))));
  const l = Math.min(Math.floor(lod), m.levels.length - 1), f = lod - l;
  bilinear(m.levels[l]!, u, v, out, 1 - f);
  if (f > 0) bilinear(m.levels[l + 1]!, u, v, out, f);
  return out;
}

// ------------------------------------------------------- closed-form crossing
//
// Glow of a direction as a function of depth d = R - r inside the front:
//   P(d) = f(d) - e^(-k D) f(d - D),   D = R - Rw,   f(d) = e^(-k d) for d > 0, else 0,
// softened by a two-sided exponential of width a (pixel, dropped map detail).
// Everything stays a sum of exponentials, so its integral over a piece of ray
// on which d is close to linear is exact.

/** Integral from minus infinity to d of f softened by width a. */
export function edgeIntegral(d: number, k: number, a: number) {
  let q = a * k;
  if (Math.abs(q - 1) < 1e-3) q = 1 - 1e-3;
  q = Math.max(q, -0.9); k = q / a;
  if (d <= 0) return a / (2 * (1 + q)) * Math.exp(d / a);
  const ramp = Math.abs(k * d) < 1e-5 ? d : -Math.expm1(-k * d) / k;
  return a / (2 * (1 + q)) + ramp / (1 - q * q) + a * Math.expm1(-d / a) / (2 * (1 - q));
}
export function edgeValue(d: number, k: number, a: number) {
  let q = a * k;
  if (Math.abs(q - 1) < 1e-3) q = 1 - 1e-3;
  q = Math.max(q, -0.9); k = q / a;
  if (d <= 0) return Math.exp(d / a) / (2 * (1 + q));
  return Math.exp(-k * d) / (1 - q * q) - Math.exp(-d / a) / (2 * (1 - q));
}

export interface HiiRegion {
  map: HiiMap;
  /** Displacement of the gas at a point (pc, region frame) by stirring; null for none. */
  stir?: ((p: readonly number[], width: number) => readonly number[]) | null;
  /** Relative clumping of the glow at a point, unit mean. */
  clump?: ((p: readonly number[], width: number) => number) | null;
}
/** What one lookup returns: geometry only, so two of them can be averaged. */
export interface HiiKnot {
  t: number; r: number; R: number; K: number; w: number; absorbed: number; soft: number;
  lnSwept: number; wall: number; closed: number;
}
export function hiiKnot(g: HiiRegion, o: readonly number[], v: readonly number[], t: number, px: number): HiiKnot {
  let p = [o[0]! + t * v[0]!, o[1]! + t * v[1]!, o[2]! + t * v[2]!];
  if (g.stir) { const q = g.stir(p, px); p = [p[0]! + q[0]!, p[1]! + q[1]!, p[2]! + q[2]!]; }
  const r = Math.max(Math.hypot(p[0]!, p[1]!, p[2]!), 1e-9);
  const m = sampleHii(g.map, [p[0]! / r, p[1]! / r, p[2]! / r], px / r);
  const R = g.map.meanR * Math.exp(m[0]!);
  // Map detail lost to filtering (spread2) and the pixel (a box, px^2 / 12) widen the front;
  // a two-sided exponential of width a has variance 2 a^2.
  const spread2 = m[1]! * R * R;
  return { t, r, R, K: m[2]!, absorbed: m[3]!, w: m[4]!, soft: Math.max(Math.sqrt(0.5 * (spread2 + px * px / 12)), 1e-4 * R),
    lnSwept: m[5]!, wall: m[6]!, closed: m[7]! };
}
/** int_w^x of the profile of shellVolume (photons used before radius x R). */
export function usedBefore(K: number, w: number, x: number) {
  return x <= w ? 0 : Math.exp(-K * (1 - x)) * x ** 3 * shellVolume(K * x, w / x);
}

/**
 * One piece of ray between two lookups. The front is the mean of the two; the
 * distance to it, d = R - r, runs straight from one end to the other.
 * glow: photons/s per pc^2 of column. sA, sB: share of the photons still left
 * at the ends (which lines shine). swept: H per cm^2 of wall crossed.
 * front: where along the piece d = 0, or -1.
 */
export interface HiiPiece { t0: number; t1: number; glow: number; sA: number; sB: number; swept: number; front: number }
export function hiiPiece(map: HiiMap, A: HiiKnot, B: HiiKnot): HiiPiece {
  const h = (x: number, y: number) => 0.5 * (x + y), dt = B.t - A.t;
  const R = Math.sqrt(A.R * B.R), K = h(A.K, B.K), w = h(A.w, B.w), a = h(A.soft, B.soft), k = K / R, D = R * (1 - w);
  const d0 = A.R - A.r, d1 = B.R - B.r, dd = d1 - d0;
  const V = shellVolume(K, w), cut = Math.exp(-Math.min(k * D, 60));
  // A symmetric blur adds its variance to the mean r^2 of the light.
  const J = h(A.absorbed, B.absorbed) * map.qH / (4 * Math.PI * (R ** 3 * V + 2 * a * a * R * shellDepth(K, w)));
  const F = (d: number) => edgeIntegral(d, k, a) - cut * edgeIntegral(d - D, k, a);
  const f = (d: number) => edgeValue(d, k, a) - cut * edgeValue(d - D, k, a);
  const flat = Math.abs(dd) < 1e-3 * a;
  const glow = Math.max(0, J * (flat ? f(h(d0, d1)) : (F(d1) - F(d0)) / dd)) * dt;
  const left = (d: number) => 1 - usedBefore(K, w, Math.min(1, Math.max(w, 1 - d / R))) / V;
  // Neutral wall: density falls as e^(d / W) outside the front, holding swept R^2 per unit solid angle.
  const W = Math.max(h(A.wall, B.wall) * R, a), e = W / R;
  const n = h(A.closed, B.closed) * Math.exp(h(A.lnSwept, B.lnSwept)) / (W * (1 + 2 * e + 2 * e * e));
  const G = (d: number) => d < 0 ? W * Math.exp(d / W) : W, g = (d: number) => d < 0 ? Math.exp(d / W) : 0;
  const swept = n * (Math.abs(dd) < 1e-3 * W ? g(h(d0, d1)) : (G(d1) - G(d0)) / dd) * dt;
  return { t0: A.t, t1: B.t, glow, sA: left(d0), sB: left(d1), swept, front: d0 * d1 < 0 ? d0 / (d0 - d1) : -1 };
}

export interface HiiWalk { pieces: HiiPiece[]; knots: number }
/**
 * Walk a ray (o relative to the source in pc, unit direction v) through the
 * region. `px`: pixel width in pc at distance t. `accuracy`: step near the
 * front in map texels.
 */
export function walkHii(g: HiiRegion, o: readonly number[], v: readonly number[], t0: number, t1: number,
  px: (t: number) => number, accuracy = 1, minStep = 0, free = 0.6): HiiWalk {
  const b = o[0]! * v[0]! + o[1]! * v[1]! + o[2]! * v[2]!, c = o[0]! ** 2 + o[1]! ** 2 + o[2]! ** 2;
  const reach = 1.35 * g.map.maxR, disc = b * b - c + reach * reach;
  const out: HiiWalk = { pieces: [], knots: 0 };
  if (disc <= 0) return out;
  const near = Math.max(t0, -b - Math.sqrt(disc)), far = Math.min(t1, -b + Math.sqrt(disc)), mid = -b;
  if (far <= near) return out;
  const texel = hiiTexel(g.map);
  let q = hiiKnot(g, o, v, near, px(near));
  out.knots++;
  while (q.t < far - 1e-9 * reach) {
    const p = px(q.t);
    // Free run while the front is far; near it, a step the map can bend over.
    const fine = Math.max(accuracy * texel * q.r, p, minStep);
    let t = q.t + Math.min(Math.max(free * Math.abs(q.R - q.r), fine), 0.35 * Math.max(q.r, 0.4 * q.R));
    if (q.t < mid && t > mid) t = mid;            // r(t) turns here
    t = Math.min(t, far);
    const e = hiiKnot(g, o, v, t, px(t));
    out.knots++;
    const s = hiiPiece(g.map, q, e);
    if (g.clump && s.glow > 0) { const x = 0.5 * (q.t + t); s.glow *= g.clump([0, 1, 2].map(i => o[i]! + x * v[i]!), Math.max(p, 0)); }
    if (s.glow > 0 || s.swept > 0) out.pieces.push(s);
    q = e;
    if (out.knots > 4096) break;
  }
  return out;
}
