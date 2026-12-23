/** CPU twin of a shell's map and of the ray integral through it (remnant-build.wgsl mips, remnant-march.wgsl rm_side). */
import { octDecode, octEncode, octWrap } from '../physics/nebular/front';

type V3 = readonly [number, number, number];
/** Channels: ln of radius over the mean, then low ions, H-alpha and [O III] per direction (mean 1). slope: of its wrinkles. */
export interface ShellMap { slope: number; levels: { n: number; data: Float64Array }[]; min: number; max: number }
/** Within this share of the radius from the front the map is read smoothly. */
export const SHELL_NEAR = 0.008;
export const SHELL_KNOTS = 24, SHELL_CLOSE = 5, SHELL_PRESS = -3;
/** Steepest a front stands to its radius, wrinkles included (RM_LEAN). */
export const SHELL_LEAN = 1.05;
/** knots: places looked at; fetches: map reads (one far from the front, five near it or four where that is known beforehand, one or two at coarser levels). */
export interface ShellSide { ha: number; o3: number; t: number; sd: number; knots: number; fetches: number }

const solid = (i: number, j: number, n: number) => {
  const x = 2 * (i + 0.5) / n - 1, y = 2 * (j + 0.5) / n - 1, z = 1 - Math.abs(x) - Math.abs(y);
  const a = z >= 0 ? x : 1 - Math.abs(y), b = z >= 0 ? y : 1 - Math.abs(x);
  return (a * a + b * b + z * z) ** -1.5;
};
/** Solid angle a bilinear read gives to a texel (rb_tent). */
const tent = (i: number, j: number, n: number) => {
  const at = (u: number) => (1 - Math.abs(1 - Math.abs(u / n))) * n - 0.5;
  let s = 0;
  for (let k = 0; k < 64; k++) { const a = ((k & 7) - 3.5) / 4, b = ((k >> 3) - 3.5) / 4; s += (1 - Math.abs(a)) * (1 - Math.abs(b)) * solid(at(i + 0.5 + a), at(j + 0.5 + b), n); }
  return s / 16;
};
/** Build a map as the shader does: mean radius and mean light exactly 1, light kept through every level. */
export function packShell(n0: number, shape: (d: V3) => { r: number; ha: number; o3: number; low?: number }, slope = 0.05): ShellMap {
  const data = new Float64Array(4 * n0 * n0), sum = [0, 0, 0, 0, 0];
  for (let j = 0; j < n0; j++) for (let i = 0; i < n0; i++) {
    const s = shape(octDecode((i + 0.5) / n0, (j + 0.5) / n0) as unknown as V3), w = solid(i, j, n0);
    const low = s.low ?? s.ha;
    data.set([s.r, low, s.ha, s.o3], 4 * (i + n0 * j));
    [1, s.r, low, s.ha, s.o3].forEach((x, c) => { sum[c]! += w * x; });
  }
  let min = 1e30, max = 0;
  for (let t = 0; t < n0 * n0; t++) {
    const r = data[4 * t]! * sum[0]! / sum[1]!;
    min = Math.min(min, r); max = Math.max(max, r);
    data[4 * t] = Math.log(r);
    for (const c of [1, 2, 3]) data[4 * t + c]! *= sum[0]! / Math.max(sum[c + 1]!, 1e-30);
  }
  const levels = [{ n: n0, data }];
  for (let n = n0 >> 1; n >= 8; n >>= 1) {
    const from = levels[levels.length - 1]!.data, to = new Float64Array(4 * n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const light = [0, 0, 0]; let ws = 0, lnR = 0;
      for (let k = 0; k < 4; k++) {
        const p = 2 * i + (k & 1), q = 2 * j + (k >> 1), w = solid(p, q, 2 * n), o = 4 * (p + 2 * n * q), h = tent(p, q, 2 * n);
        lnR += w * from[o]!; ws += w;
        for (let c = 0; c < 3; c++) light[c]! += h * from[o + 1 + c]!;
      }
      const fit = 1 / (4 * tent(i, j, n));
      to.set([lnR / ws, ...light.map(x => x * fit)], 4 * (i + n * j));
    }
    levels.push({ n, data: to });
  }
  return { slope, levels, min, max };
}
function read(m: ShellMap, l: number, u: number, v: number, w: number, out: number[]) {
  const { n, data } = m.levels[l]!, x = u * n - 0.5, y = v * n - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
  for (let q = 0; q < 4; q++) {
    const [p, r] = octWrap(i + (q & 1), j + (q >> 1), n), k = w * (q & 1 ? a : 1 - a) * (q >> 1 ? b : 1 - b);
    for (let c = 0; c < 4; c++) out[c]! += k * data[4 * (p + n * r) + c]!;
  }
}
/** fine: whether the front is near enough for its creases to matter; else one plain read does. */
export function sampleShell(m: ShellMap, d: V3, angle: number, fine: (lnR: number) => boolean = () => true, close = false) {
  const [u, v] = octEncode(d) as unknown as [number, number], n = m.levels[0]!.n, out = [0, 0, 0, 0];
  const lod = Math.min(m.levels.length - 1, Math.max(0, Math.log2(Math.max(angle / (Math.sqrt(4 * Math.PI) / n), 1e-6))));
  if (lod > 0) {
    const l = Math.floor(lod), f = lod - l;
    read(m, l, u, v, f > 0.01 ? 1 - f : 1, out);
    if (f > 0.01) read(m, l + 1, u, v, f, out);
    return { m: out, fetches: f > 0.01 ? 2 : 1, lod };
  }
  if (!close) { read(m, 0, u, v, 1, out); if (!fine(out[0]!)) return { m: out, fetches: 1, lod }; }
  out.fill(0);
  const ax = [u, v].map(t => {
    const x = t * n - 0.5, i = Math.floor(x), f = x - i, g = 1 - f, w1 = (4 - 6 * f * f + 3 * f ** 3) / 6, w3 = f ** 3 / 6, a = g ** 3 / 6 + w1;
    const hold = (z: number) => Math.min(n, Math.max(-1, z)) + 0.5;
    return { a, lo: hold(i - 1 + w1 / a) / n, hi: hold(i + 1 + w3 / (1 - a)) / n };
  });
  for (let k = 0; k < 4; k++) read(m, 0, k & 1 ? ax[0]!.hi : ax[0]!.lo, k >> 1 ? ax[1]!.hi : ax[1]!.lo,
    (k & 1 ? 1 - ax[0]!.a : ax[0]!.a) * (k >> 1 ? 1 - ax[1]!.a : ax[1]!.a), out);
  return { m: out, fetches: close ? 4 : 5, lod };
}
function erf(x: number) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x < 0 ? -y : y;
}
/** Mean of a unit Gaussian layer of width d over a piece on which the distance runs straight from a to b. */
export function layerMean(a: number, b: number, d: number) {
  if (Math.abs(b - a) < 0.02 * d) return 0.39894228 / d * Math.exp(-0.5 * ((a + b) / 2 / d) ** 2);
  return 0.5 * (erf(b / d / Math.SQRT2) - erf(a / d / Math.SQRT2)) / (b - a);
}
/**
 * The two sides of a shell of mean radius R (pc) round the origin on a ray o + t v (|v| = 1), clipped to [t0, t1].
 * Light in units of the shell's own total, per pc^2 of sky.
 */
export function walkShell(m: ShellMap, R: number, o: V3, v: V3, px: number, t0 = -1e9, t1 = 1e9, knots = SHELL_KNOTS, stride = 0.92, near = 1.8): ShellSide[] {
  const ts = -(o[0] * v[0] + o[1] * v[1] + o[2] * v[2]), nn = Math.max(0, o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - ts * ts);
  const room = 2 * px + 0.02 * R, hi = R * m.max + room, lo = Math.max(0, R * m.min - room);
  if (nn >= hi * hi) return [];
  const h1 = Math.sqrt(hi * hi - nn), h0 = Math.sqrt(Math.max(lo * lo - nn, 0));
  let fetches = 0;
  const texel = Math.sqrt(4 * Math.PI) / m.levels[0]!.n;
  const at = (t: number, close = false) => {
    const p = [0, 1, 2].map(c => o[c]! + t * v[c]!), r = Math.max(1e-6, Math.hypot(p[0]!, p[1]!, p[2]!));
    const s = sampleShell(m, p.map(x => x / r) as unknown as V3, px / r, l => Math.abs(r - R * Math.exp(l)) < SHELL_NEAR * R + 3 * px, close), Rd = R * Math.exp(s.m[0]!);
    fetches += s.fetches;
    // Folds between the map's first level and the one read.
    const gone = Rd * texel * (2 ** s.lod - 1) * (1.25 * m.slope + 0.1), c = Math.min(1, Math.abs(p[0]! * v[0] + p[1]! * v[1] + p[2]! * v[2]) / r);
    return { f: r - Rd, r, ha: s.m[2]!, o3: s.m[3]!, wide: gone * gone, lag: 0.002 * Rd, turn: c + SHELL_LEAN * Math.sqrt(1 - c * c) };
  };
  return ([[ts - h1, ts - h0], [ts + h0, ts + h1]] as const).map(([a, b]) => {
    const ta = Math.max(t0, a), tb = Math.min(t1, b), out: ShellSide = { ha: 0, o3: 0, t: 0, sd: 0, knots: 0, fetches: 0 };
    if (tb <= ta) return out;
    fetches = 0;
    let t = ta, A = at(t), n = 1, mean = 0, sq = 0;
    for (let k = 1; k < knots && t < tb; k++, n++) {
      const d = Math.sqrt(0.16 * px * px + A.wide), gap = Math.min(Math.abs(A.f), Math.abs(A.f + A.lag));
      const h = Math.max(stride * Math.max(0.45, 1 - 2 * px / A.r) * gap / A.turn, Math.min(near * Math.max(px, d), 0.08 * A.r), (tb - t) / (knots - k) * Math.min(1, Math.max(0, (k - SHELL_PRESS) / (knots - 1 - SHELL_PRESS)))), u = Math.min(tb, t + h), B = at(u, gap < 0.6 * SHELL_NEAR * A.r);
      const piece = (P: typeof A, Q: typeof A, p: number, q: number) => {
        const w = Math.sqrt(0.16 * px * px + 0.5 * (P.wide + Q.wide)), e = Math.min(q - p, 8 * (Math.abs(P.f - Q.f) + 3 * w)) / (P.r * Q.r) * 0.5 / (4 * Math.PI);
        const side = 0.5 + (Math.abs(Q.f) / Math.max(Math.abs(P.f) + Math.abs(Q.f), 1e-12) - 0.5) * Math.min(1, Math.max(0, (q - p) / (40 * w) - 1));
        const ha = e * layerMean(P.f + P.lag, Q.f + Q.lag, w) * 2 * (side * P.ha + (1 - side) * Q.ha), c = 0.5 * (p + q) - ta;
        out.ha += ha; out.o3 += e * layerMean(P.f, Q.f, w) * 2 * (side * P.o3 + (1 - side) * Q.o3);
        mean += ha * c; sq += ha * c * c;
      };
      // A long step through the front: close in on where it crosses before adding its light.
      let P = A, Q = B, p = t, q = u;
      for (let i = 0; i < SHELL_CLOSE && P.f * Q.f < 0 && q - p > 3 * (Math.max(px, d) + A.lag); i++, n++) {
        // Aim a little past the crossing on the side of the farther end, so that both ends come close.
        const x = p + (q - p) * P.f / (P.f - Q.f), off = (q - x > x - p ? 1 : -1) * Math.min(1.2 * (Math.max(px, d) + A.lag), 0.3 * (q - p));
        const m = Math.min(q - 0.05 * (q - p), Math.max(p + 0.05 * (q - p), x + off)), C = at(m, true);
        if (C.f * P.f > 0) { piece(P, C, p, m); P = C; p = m; } else { piece(C, Q, m, q); Q = C; q = m; }
      }
      piece(P, Q, p, q);
      t = u; A = B;
    }
    const c = mean / Math.max(out.ha, 1e-30);
    return { ...out, t: ta + c, sd: Math.sqrt(Math.max(0, sq / Math.max(out.ha, 1e-30) - c * c)), knots: n, fetches };
  });
}
