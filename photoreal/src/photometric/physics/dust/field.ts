// The world-space dust detail field (dust-field.wgsl) and its bake.
//
// dust_field(world, footprint) is a product of five unit-mean octaves of
// one periodic 64^3 RGBA tile, each fetched once with a mip bias set by the
// pixel footprint. The mips average *density*, so every octave keeps unit
// mean at every footprint and fades to exactly 1 once its period is
// unresolved: no aliasing, no flicker, no bias (tools: /tmp/dust-noise lab).
//
// Tile channels (each unit-mean density, baked log sigma in CHANNEL_SIGMA):
//   r  shocked   log density advected by a mixed solenoidal + compressive
//                flow (ds/dt = -v.grad s - div v): billowing voids with thin
//                dense sheets and folds, as in supersonic MHD boxes.
//   g  network   warped Worley walls (sheets) and triple lines (filaments,
//                hubs where they meet): the cobweb / hub-filament network.
//   b  ridged    warped ridged sheets -|g1| - .6|g2| over fBm: fine wispy
//                striations.
//   a  regime    smooth field in [0, 1] that moves each octave between
//                billow, network and striation, so the morphology is not
//                stationary across the disc.
// Octave recipe and selection: DUST_OCTAVES (measured, RESEARCH in /tmp).
import { randF32 } from '../../../rosse-core/rng';
import { STREAM_PHOTO_DUST } from '../../../rosse-core/streams';
import { f32ToF16Bits } from '../../types';

export const DUST_TILE = 64;
export const CHANNEL_SIGMA = [1.5, 1.2, 0.9] as const;

// Per octave: tile channel weights at regime 0 and at regime 1 (r, g, b),
// and contrast w = sigma_octave / sigma_channel (density lerp toward 1).
// Periods fall by RATIO per octave from the top scale.
export const DUST_OCTAVES = [
  { lo: [1, 0, 0], hi: [1, 0, 0], w: 1.0 },
  { lo: [1, 0, 0], hi: [0, 1, 0], w: 0.9 },
  { lo: [0, 1, 0], hi: [0, 0.5, 0.5], w: 0.75 },
  { lo: [0, 0, 1], hi: [0, 0.5, 0.5], w: 0.67 },
  { lo: [0, 0, 1], hi: [0, 0, 1], w: 0.45 },
] as const;

// ------------------------------------------------------------------ bake

const SEED = 0x5d057;

function fft3(re: Float64Array, im: Float64Array, n: number, inverse: boolean) {
  const swaps: number[] = [];
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) { j ^= bit; bit >>= 1; }
    j ^= bit;
    if (i < j) swaps.push(i, j);
  }
  const sign = inverse ? 1 : -1;
  for (const stride of [1, n, n * n]) {
    for (let line = 0; line < n * n; line++) {
      const start = line % stride + Math.floor(line / stride) * n * stride;
      for (let k = 0; k < swaps.length; k += 2) {
        const x = start + swaps[k]! * stride, y = start + swaps[k + 1]! * stride;
        const r = re[x]!, m = im[x]!;
        re[x] = re[y]!; im[x] = im[y]!; re[y] = r; im[y] = m;
      }
      for (let half = 1; half < n; half *= 2) {
        for (let j = 0; j < half; j++) {
          const a = sign * Math.PI * j / half, c = Math.cos(a), s = Math.sin(a);
          for (let k = j; k < n; k += 2 * half) {
            const x = start + k * stride, y = x + half * stride;
            const r = re[y]! * c - im[y]! * s, m = im[y]! * c + re[y]! * s;
            re[y] = re[x]! - r; im[y] = im[x]! - m;
            re[x]! += r; im[x]! += m;
          }
        }
      }
    }
  }
}

const freq = (i: number, n: number) => (i < n / 2 ? i : i - n);

/** Random complex spectrum with 3D power k^-slope on kmin <= |k| <= kmax (cycles per tile). */
function spectrum(n: number, slope: number, salt: number, kmin: number, kmax = n / 2) {
  const re = new Float64Array(n ** 3), im = new Float64Array(n ** 3);
  for (let i = 0; i < n ** 3; i++) {
    const k = Math.hypot(freq(i % n, n), freq((i / n | 0) % n, n), freq(i / (n * n) | 0, n));
    if (k < kmin || k > kmax) continue;
    const amp = k ** (-slope / 2);
    const u = Math.max(randF32(SEED + salt, STREAM_PHOTO_DUST, i, 0), 1e-12), v = randF32(SEED + salt, STREAM_PHOTO_DUST, i, 1);
    const r = amp * Math.sqrt(-2 * Math.log(u));
    re[i] = r * Math.cos(2 * Math.PI * v);
    im[i] = r * Math.sin(2 * Math.PI * v);
  }
  return { re, im };
}

/** Real part of the inverse transform of (spectrum times i k_axis) or the spectrum itself (axis -1), or of -k^2 times it (axis 3). */
function realField(n: number, s: { re: Float64Array; im: Float64Array }, axis = -1) {
  const re = new Float64Array(s.re), im = new Float64Array(s.im);
  if (axis >= 0) {
    for (let i = 0; i < n ** 3; i++) {
      const k = [freq(i % n, n), freq((i / n | 0) % n, n), freq(i / (n * n) | 0, n)];
      const w = 2 * Math.PI / n;
      if (axis === 3) {
        const m = -(k[0]! ** 2 + k[1]! ** 2 + k[2]! ** 2) * w * w;
        re[i]! *= m; im[i]! *= m;
      } else {
        const m = k[axis]! * w, r = re[i]!;
        re[i] = -im[i]! * m; im[i] = r * m;
      }
    }
  }
  fft3(re, im, n, true);
  return re;
}

function standardise(f: Float64Array) {
  let m = 0, v = 0;
  for (const x of f) m += x;
  m /= f.length;
  for (const x of f) v += (x - m) ** 2;
  const s = Math.sqrt(v / f.length) || 1;
  for (let i = 0; i < f.length; i++) f[i] = (f[i]! - m) / s;
  return f;
}

const grf = (n: number, slope: number, salt: number, kmin = 2, kmax = n / 2) =>
  standardise(realField(n, spectrum(n, slope, salt, kmin, kmax)));

/** Divergence-free (curl of a vector potential) or curl-free (gradient) velocity, unit rms; div for the latter. */
function velocity(n: number, salt: number, kind: 'curl' | 'grad', kmax: number) {
  const v = [new Float64Array(n ** 3), new Float64Array(n ** 3), new Float64Array(n ** 3)];
  let div: Float64Array | null = null;
  if (kind === 'curl') {
    const A = [0, 1, 2].map(c => spectrum(n, 11 / 3 + 2, salt + c, 1, kmax));
    const d = (c: number, ax: number) => realField(n, A[c]!, ax);
    const parts = [[d(2, 1), d(1, 2)], [d(0, 2), d(2, 0)], [d(1, 0), d(0, 1)]];
    for (let c = 0; c < 3; c++) for (let i = 0; i < n ** 3; i++) v[c]![i] = parts[c]![0]![i]! - parts[c]![1]![i]!;
  } else {
    const phi = spectrum(n, 11 / 3 + 2, salt, 1, kmax);
    for (let c = 0; c < 3; c++) v[c] = realField(n, phi, c);
    div = realField(n, phi, 3);
  }
  let rms = 0;
  for (let i = 0; i < n ** 3; i++) rms += v[0]![i]! ** 2 + v[1]![i]! ** 2 + v[2]![i]! ** 2;
  rms = Math.sqrt(rms / n ** 3);
  for (const c of v) for (let i = 0; i < c.length; i++) c[i]! /= rms;
  if (div) for (let i = 0; i < div.length; i++) div[i]! /= rms;
  return { v, div };
}

/** Periodic trilinear sample at texel-index coordinates (texel i at position i). */
function sampleWrap(f: Float64Array, n: number, x: number, y: number, z: number) {
  const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
  const tx = x - fx, ty = y - fy, tz = z - fz;
  const m = (a: number) => ((a % n) + n) % n;
  const x0 = m(fx), x1 = m(fx + 1), y0 = m(fy) * n, y1 = m(fy + 1) * n, z0 = m(fz) * n * n, z1 = m(fz + 1) * n * n;
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(f[x0 + y0 + z0]!, f[x1 + y0 + z0]!, tx), l(f[x0 + y1 + z0]!, f[x1 + y1 + z0]!, tx), ty),
    l(l(f[x0 + y0 + z1]!, f[x1 + y0 + z1]!, tx), l(f[x0 + y1 + z1]!, f[x1 + y1 + z1]!, tx), ty), tz);
}

function warp(f: Float64Array, n: number, v: Float64Array[], amount: number) {
  const out = new Float64Array(n ** 3);
  for (let i = 0; i < n ** 3; i++) {
    const x = i % n, y = (i / n | 0) % n, z = i / (n * n) | 0;
    out[i] = sampleWrap(f, n, x - amount * v[0]![i]!, y - amount * v[1]![i]!, z - amount * v[2]![i]!);
  }
  return out;
}

/** Mixed-driving advection of log density (continuity in log form), mean density held at 1. */
function shocked(n: number) {
  const chi = 0.45, steps = 14, dt = 0.012 * n;
  const vs = velocity(n, 70, 'curl', 8).v, gc = velocity(n, 80, 'grad', 8);
  const v = [0, 1, 2].map(c => vs[c]!.map((x, i) => Math.sqrt(1 - chi * chi) * x + chi * gc.v[c]![i]!));
  const dv = gc.div!.map(x => chi * x);
  let s = grf(n, 11 / 3, 3).map(x => 0.5 * x);
  for (let k = 0; k < steps; k++) {
    const next = new Float64Array(n ** 3);
    let mean = 0;
    for (let i = 0; i < n ** 3; i++) {
      const x = i % n, y = (i / n | 0) % n, z = i / (n * n) | 0;
      // Midpoint backtrace through the steady flow.
      const mx = x - 0.5 * dt * v[0]![i]!, my = y - 0.5 * dt * v[1]![i]!, mz = z - 0.5 * dt * v[2]![i]!;
      const fx = x - dt * sampleWrap(v[0]!, n, mx, my, mz);
      const fy = y - dt * sampleWrap(v[1]!, n, mx, my, mz);
      const fz = z - dt * sampleWrap(v[2]!, n, mx, my, mz);
      next[i] = sampleWrap(s, n, fx, fy, fz) - dt * 0.5 * (dv[i]! + sampleWrap(dv, n, fx, fy, fz));
      mean += Math.exp(next[i]!);
    }
    const shift = Math.log(mean / n ** 3);
    s = next.map(x => x - shift);
  }
  return standardise(s);
}

/** Warped Worley walls (F2 - F1) and triple lines (F3 - F2) with a lognormal modulation. */
function network(n: number) {
  const cells = 4, L = n / cells, w = 0.07;
  const pts: number[][] = [];
  for (let i = 0; i < cells ** 3; i++) {
    const c = [i % cells, (i / cells | 0) % cells, i / (cells * cells) | 0];
    pts.push(c.map((x, a) => (x + randF32(SEED + 200, STREAM_PHOTO_DUST, i, a)) * L));
  }
  const wall = new Float64Array(n ** 3), line = new Float64Array(n ** 3);
  for (let i = 0; i < n ** 3; i++) {
    const p = [i % n + 0.5, (i / n | 0) % n + 0.5, (i / (n * n) | 0) + 0.5];
    const cell = p.map(x => Math.floor(x / L));
    const d = [Infinity, Infinity, Infinity];
    for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const c = [cell[0]! + dx, cell[1]! + dy, cell[2]! + dz];
      const w3 = c.map(x => ((x % cells) + cells) % cells);
      const q = pts[w3[0]! + cells * (w3[1]! + cells * w3[2]!)]!;
      const r = Math.hypot(...[0, 1, 2].map(a => q[a]! + (c[a]! - w3[a]!) * L - p[a]!));
      if (r < d[2]!) {
        if (r < d[0]!) { d[2] = d[1]!; d[1] = d[0]!; d[0] = r; }
        else if (r < d[1]!) { d[2] = d[1]!; d[1] = r; }
        else d[2] = r;
      }
    }
    wall[i] = (d[1]! - d[0]!) / L;
    line[i] = (d[2]! - d[1]!) / L;
  }
  const v = velocity(n, 90, 'curl', 8).v;
  const ww = warp(wall, n, v, 0.06 * n), ll = warp(line, n, v, 0.06 * n);
  const s = new Float64Array(n ** 3);
  for (let i = 0; i < s.length; i++) {
    s[i] = Math.log(0.15 + Math.exp(-((ww[i]! / w) ** 2)) + 1.5 * Math.exp(-((ww[i]! ** 2 + ll[i]! ** 2) / (0.8 * w) ** 2)));
  }
  standardise(s);
  const g = grf(n, 11 / 3, 4);
  return standardise(s.map((x, i) => x + 0.7 * g[i]!));
}

/** Warped ridged sheets over an fBm base. */
function ridged(n: number) {
  const v = velocity(n, 50, 'curl', 6).v;
  const g1 = warp(grf(n, 11 / 3, 1, 2, n / 4), n, v, 0.10 * n);
  const g2 = warp(grf(n, 11 / 3, 2, 4, n / 3), n, v, 0.06 * n);
  const r = standardise(g1.map((x, i) => -Math.abs(x) - 0.6 * Math.abs(g2[i]!)));
  const base = grf(n, 11 / 3, 5);
  return standardise(r.map((x, i) => 0.8 * x + 0.6 * base[i]!));
}

/** Log fields of the three structure channels and the regime field, standardised. */
export function dustTileLogFields(n = DUST_TILE) {
  return { shocked: shocked(n), network: network(n), ridged: ridged(n), regime: grf(n, 11 / 3, 6, 1, 3) };
}

/**
 * Unit-mean RGBA density tile with density-averaged mips, as float32 per level
 * (index 4 * (x + n (y + n z)) + c). The regime channel is a smoothstep of
 * its field in [0, 1].
 */
export function bakeDustTile(n = DUST_TILE) {
  const f = dustTileLogFields(n);
  const chans = [f.shocked, f.network, f.ridged];
  let level = new Float32Array(4 * n ** 3);
  for (let c = 0; c < 3; c++) {
    let sum = 0;
    for (let i = 0; i < n ** 3; i++) sum += level[4 * i + c] = Math.exp(CHANNEL_SIGMA[c]! * chans[c]![i]!);
    for (let i = 0; i < n ** 3; i++) level[4 * i + c]! *= n ** 3 / sum;
  }
  for (let i = 0; i < n ** 3; i++) {
    const x = Math.min(Math.max(0.5 + 0.6 * f.regime[i]!, 0), 1);
    level[4 * i + 3] = x * x * (3 - 2 * x);
  }
  const levels: { n: number; data: Float32Array }[] = [];
  for (let m = n; ; m >>= 1) {
    levels.push({ n: m, data: level });
    if (m === 1) return levels;
    const h = m >> 1, next = new Float32Array(4 * h ** 3);
    for (let z = 0; z < m; z++) for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
      const src = 4 * (x + m * (y + m * z)), dst = 4 * ((x >> 1) + h * ((y >> 1) + h * (z >> 1)));
      for (let c = 0; c < 4; c++) next[dst + c]! += level[src + c]! / 8;
    }
    level = next;
  }
}

export const dustTileF16 = (levels = bakeDustTile()) =>
  levels.map(({ n, data }) => ({ n, data: Uint16Array.from(data, f32ToF16Bits) }));

// ------------------------------------------------------------------ runtime twin

export interface DustFieldParams {
  /** Period of the coarsest octave in scene units. */
  topPeriod: number;
  /** Period ratio between octaves. */
  ratio: number;
  /** Multiplier on the host's backtrace (angle, strain); with the log-spiral default it is gamma = R dtheta/dR (signed by winding) and structure stretches by (|g| + sqrt(4 + g^2)) / 2. */
  shear: number;
  /** Core radius (scene units) inside which the log-spiral default shear fades. */
  core: number;
  /** Vertical compression of structure. */
  vertical: number;
  /** Global contrast multiplier on each octave (1 = calibrated). */
  strength: number;
  /** How far the regime field moves octaves from their low to high mix. */
  regime: number;
  phase: [number, number, number];
}

export const DUST_FIELD_FLOATS = 12;
export function dustFieldUniform(p: DustFieldParams) {
  return Float32Array.of(p.topPeriod, p.ratio, p.shear, p.vertical, p.strength, p.core, p.regime, 0, ...p.phase, 0);
}

// Exact rotation by an irrational angle (rows 1/3 (1 2 2; 2 1 -2; -2 2 -1)), raised per octave.
export const OCTAVE_ROTATIONS: number[][] = (() => {
  const R = [1, 2, 2, 2, 1, -2, -2, 2, -1].map(x => x / 3);
  const out: number[][] = [];
  let M = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let k = 0; k < DUST_OCTAVES.length; k++) {
    M = [0, 1, 2].flatMap(r => [0, 1, 2].map(c => R[3 * r]! * M[c]! + R[3 * r + 1]! * M[3 + c]! + R[3 * r + 2]! * M[6 + c]!));
    out.push(M.slice());
  }
  return out;
})();
// Golden-ratio offsets per octave (tile units) so octaves never share a lattice origin.
export const OCTAVE_OFFSETS = DUST_OCTAVES.map((_, k) => [0.6180339 * (k + 1) % 1, 0.7548777 * (k + 1) % 1, 0.5698403 * (k + 1) % 1]);

/** Host shear (backtrace angle, strain) at radius r: the raster passes eddy_shear. */
export type ShearFn = (r: number) => readonly [number, number];

/** Default host shear: theta = ln R (unit strain everywhere), faded inside the core. */
export const logSpiralShear = (p: DustFieldParams): ShearFn => r => {
  const c2 = p.core * p.core, r2 = r * r;
  return [0.5 * Math.log((r2 + c2) / c2), r2 / (r2 + c2)];
};

/** Map world to the sheared flow frame; returns the frame point and the largest stretch of the map. */
export function dustFrame(p: DustFieldParams, w: readonly [number, number, number], shear: ShearFn = logSpiralShear(p)) {
  const [angle, strain] = shear(Math.hypot(w[0], w[1]));
  const theta = angle * p.shear, g = strain * p.shear;
  const c = Math.cos(theta), s = Math.sin(theta);
  const stretch = Math.max(0.5 * (Math.abs(g) + Math.sqrt(4 + g * g)), p.vertical);
  return { q: [c * w[0] - s * w[1], s * w[0] + c * w[1], w[2] * p.vertical] as const, stretch };
}

export type TileSampler = (uvw: readonly [number, number, number], lod: number) => readonly [number, number, number, number];

/** Trilinear periodic sampler with mip interpolation over a baked tile (texel centres at (i + .5) / n). */
export function tileSampler(levels: { n: number; data: Float32Array }[]): TileSampler {
  const fetch = (lv: { n: number; data: Float32Array }, u: readonly number[]) => {
    const n = lv.n, out = [0, 0, 0, 0];
    const x = u.map(a => a * n - 0.5);
    const f = x.map(Math.floor), t = x.map((a, i) => a - f[i]!);
    for (let k = 0; k < 8; k++) {
      const o = [k & 1, (k >> 1) & 1, (k >> 2) & 1];
      const idx = o.map((b, i) => ((((f[i]! + b) % n) + n) % n));
      const wgt = o.reduce((a, b, i) => a * (b ? t[i]! : 1 - t[i]!), 1);
      const base = 4 * (idx[0]! + n * (idx[1]! + n * idx[2]!));
      for (let c = 0; c < 4; c++) out[c]! += wgt * lv.data[base + c]!;
    }
    return out;
  };
  return (uvw, lod) => {
    const top = levels.length - 1;
    const l = Math.min(Math.max(lod, 0), top), l0 = Math.floor(l), fr = l - l0;
    const a = fetch(levels[l0]!, uvw);
    if (fr === 0 || l0 === top) return a as [number, number, number, number];
    const b = fetch(levels[l0 + 1]!, uvw);
    return a.map((v, i) => v + fr * (b[i]! - v)) as [number, number, number, number];
  };
}

/** CPU twin of dust_field (dust-field.wgsl). */
export function dustField(p: DustFieldParams, tile: TileSampler, world: readonly [number, number, number], footprint: number, shear?: ShearFn) {
  const { q, stretch } = dustFrame(p, world, shear);
  const maxLod = Math.log2(DUST_TILE);
  let density = 1;
  let regime = 0.5;
  for (let k = 0; k < DUST_OCTAVES.length; k++) {
    const period = p.topPeriod / p.ratio ** k;
    const lod = Math.log2(Math.max(footprint * stretch * DUST_TILE / period, 1e-6));
    if (lod >= maxLod) break;
    const R = OCTAVE_ROTATIONS[k]!, o = OCTAVE_OFFSETS[k]!;
    const uvw = [0, 1, 2].map(r => (R[3 * r]! * q[0] + R[3 * r + 1]! * q[1] + R[3 * r + 2]! * q[2]) / period + o[r]! + p.phase[r]!) as unknown as [number, number, number];
    const t = tile(uvw, Math.max(lod, 0));
    if (k === 0) regime = Math.min(Math.max(0.5 + p.regime * (t[3] - 0.5), 0), 1);
    const oc = DUST_OCTAVES[k]!;
    let d = 0;
    for (let c = 0; c < 3; c++) d += t[c]! * (oc.lo[c]! + regime * (oc.hi[c]! - oc.lo[c]!));
    density *= 1 + Math.min(oc.w * p.strength, 1) * (d - 1);
  }
  return density;
}

/** Defaults in kpc, converted to scene units. */
export function defaultDustFieldParams(kpcPerUnit: number, winding = 1): DustFieldParams {
  return {
    topPeriod: 1.0 / kpcPerUnit,
    ratio: 4.0,
    // Fitted to the Planck Earth-view windows (sky-earth.json) in the lab
    // with a converged march (steps ~1% of range): sigma_lnN .65/.60 (Planck
    // .63/.64), tail -5.1/-4.4 (-5.3/-4.2), E(k) slope -2.05/-1.94
    // (-2.08/-1.73), Minkowski asymmetry 1/1 (1/1), low|mid latitude.
    // Anisotropy .43/.53 is more horizontal than Planck's .63/.83.
    shear: 0.8 * Math.sign(winding || 1),
    core: 1.0 / kpcPerUnit,
    vertical: 1.1,
    strength: 1.0,
    regime: 1.0,
    phase: [0.137, 0.611, 0.293],
  };
}
