// World-space substructure below the gas deposit's outer scale.
// Each octave samples one narrow band of log density. RGB encode the same
// band at three contrasts so interpolation stays in *density* space:
// all mips, intermediate gains and partially resolved bands have mean one.
// Alpha carries a softened inverse field for the filamentary contribution.
import { randF32 } from '../../../core/rng';
import { STREAM_PHOTO_DUST } from '../../../core/streams';
import { f32ToF16Bits } from '../../types';
import { GAMER_DEFAULTS, GAMER_LANES, GAMER_OCTAVE_RMS, gamerPhi, gamerSpectrum, gamerSum, type Drawn, type GamerParams } from './gamer';

export const DUST_TILE = 64;
export const CHANNEL_SIGMA = [0.36, 0.56, 0.76, 0.76] as const;
const SEED = 0x5d057;
const draw = (k: number, axis: number) => randF32(SEED + 400, STREAM_PHOTO_DUST, k, axis);

// P_log(k) ~ k^-2.8 gives rms per octave ~ k^0.1. Normalise in quadrature.
const gain = 1.07;
const sigma0 = 1.9 * Math.sqrt((gain ** 2 - 1) / (gain ** 24 - 1));
export const DUST_OCTAVES = [1, 1.5, 2, 2.25, 2.5, 2.75, 3, 3.2, 3.4, 3.6, 3.8, 4].map((vertical, k) => ({
  vertical,
  ratioScale: 0.965 + 0.07 * draw(k, 3),
  sigma: sigma0 * gain ** k,
}));

// ------------------------------------------------------------------ bake

export function fft3(re: Float64Array, im: Float64Array, n: number, inverse: boolean) {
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

function standardise(f: Float64Array) {
  let m = 0, v = 0;
  for (const x of f) m += x;
  m /= f.length;
  for (const x of f) v += (x - m) ** 2;
  const s = Math.sqrt(v / f.length) || 1;
  for (let i = 0; i < f.length; i++) f[i] = (f[i]! - m) / s;
  return f;
}

// Four outer wavelengths per texture axis. Eight cells put the peak
// of gradient noise (~0.8 cycles/cell) near the old band's geometric
// centre, with 512 independent gradients instead of a few plane waves.
// Wrap only the gradient addresses. The quintic fade is C2 at the seam.
export const TILE_SPAN = 4;
function gradientBand(n: number, cells: number, salt: number) {
  const gradients = Array.from({ length: cells ** 3 }, (_, i) => {
    const z = 2 * draw(i, salt) - 1, a = 2 * Math.PI * draw(i, salt + 1);
    const r = Math.sqrt(1 - z * z);
    return [r * Math.cos(a), r * Math.sin(a), z] as const;
  });
  const fade = (t: number) => t ** 3 * (10 + t * (6 * t - 15));
  const axis = Array.from({length: n}, (_, i) => {
    const x = (i + .5) * cells / n, j = Math.floor(x), t = x - j;
    return [{ j, d: t, w: 1 - fade(t) }, { j: (j + 1) % cells, d: t - 1, w: fade(t) }];
  });
  const field = new Float64Array(n ** 3);
  let i = 0;
  for (const az of axis) for (const ay of axis) for (const ax of axis) {
    let f = 0;
    for (const z of az) for (const y of ay) for (const x of ax) {
      const g = gradients[x.j + cells * (y.j + cells * z.j)]!;
      f += x.w * y.w * z.w * (g[0] * x.d + g[1] * y.d + g[2] * z.d);
    }
    field[i++] = f;
  }
  return standardise(field);
}

// GAMER inverse sum, evaluated in log space. Fix the power at the
// noise-fit solar calibration point (the bake is shared). Solve the
// softening length in standard deviations so the powered channel has
// the prescribed log width, before normalising its arithmetic mean.
// P(k) ~ k^-2.8 gives k^-1.4 amplitude for individual modes.
export function dustTileLogFields(n = DUST_TILE) {
  const base = gradientBand(n, 8, 4);
  const detail = gradientBand(n, 11, 6);
  const alpha = columnTargets(8.2 / 12.5)!.alpha;
  const gain = (11 / 8) ** -1.4;
  for (let i = 0; i < base.length; i++) detail[i] = (base[i]! + gain * detail[i]!) ** 2;
  let low = 0, high = 16;
  // Stratify over the flattened cube with an odd stride.
  for (let step = 0; step < 18; step++) {
    const floor2 = (low + high) * .5;
    let sum = 0, squares = 0, count = 0;
    for (let i = 0; i < detail.length; i += 17) {
      const f = -.5 * alpha * Math.log(floor2 + detail[i]!);
      sum += f;
      squares += f * f;
      count++;
    }
    if (squares / count - (sum / count) ** 2 > CHANNEL_SIGMA[3] ** 2) low = floor2;
    else high = floor2;
  }
  for (let i = 0; i < detail.length; i++) detail[i] = -.5 * Math.log(high + detail[i]!);
  return { base, detail: standardise(detail) };
}

export function bakeDustTile(n = DUST_TILE) {
  const { base, detail } = dustTileLogFields(n);
  let level = new Float32Array(4 * n ** 3);
  for (let c = 0; c < 4; c++) {
    const band = c === 3 ? detail : base;
    let sum = 0;
    for (let i = 0; i < n ** 3; i++) sum += level[4 * i + c] = Math.exp(CHANNEL_SIGMA[c]! * band[i]!);
    for (let i = 0; i < n ** 3; i++) level[4 * i + c]! *= n ** 3 / sum;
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
  /** Relative field alignment, blending in the alternate fine structure above unity. */
  regime: number;
  phase: [number, number, number];
  /** Radius (scene units) where the largest eddies reach the top period, and their size at the centre over it. Absent: the top period everywhere. */
  /** Length of path one read stands for (gamer_depth in dust-field.wgsl); 0, the default, for a point. */
  depth?: number;
  drive?: [number, number];
  /** Heights in the pattern count from the galaxy's plane, not from the warped layer: the accepted look. */
  flat?: boolean;
  /** Height over the layer (scene units) past which the pattern is drawn out upwards (dustRise). */
  rise?: number;
  /** The noise of cloud/galaxy-real (gamer.ts GAMER_LANES). */
  lanes?: boolean;
}
/** Which noise a field has. */
export const gamerOf = (p: Pick<DustFieldParams, 'lanes'>) => p.lanes ? GAMER_LANES : GAMER_DEFAULTS;

// noise-fit relations.csv. Projected targets, calibrated only on
// 0.30..0.85 R25 at the survey beam. Never substitute a projected width
// for the volume Mach variance. H uses disc-averaged stellar Msun/pc².
export function columnTargets(rOverR25: number) {
  if (!(rOverR25 >= .30 && rOverR25 <= .85)) return undefined;
  return { sigmaLn: .421143156 + 1.031537804 * rOverR25,
    alpha: 1.443884997 + 1.902744385 * rOverR25 };
}

export function inverseWeight(stars: number, r25Kpc: number) {
  const h = Math.log10(stars / (Math.PI * (1000 * r25Kpc) ** 2 * 100));
  return h >= -1.040841 && h <= .108085 ? Math.max(0, .059197666 + .059866056 * h) : undefined;
}

export const DUST_FIELD_FLOATS = 32;
/** dust-field.wgsl DustFieldParams: scale, shape, phase, amp[4] (16 x a_k / sigma_band), gamer (alpha, octave rms, band decay). */
export function dustFieldUniform(p: DustFieldParams, g: GamerParams = gamerOf(p)) {
  const { band } = gamerSpectrum(g, p.ratio);
  return Float32Array.of(p.topPeriod, p.ratio, p.shear, p.vertical, p.strength > 0 ? 1 : 0, p.core, ...(p.drive ?? [0, 0]), ...p.phase, p.flat ? 1 : p.rise ? -p.rise : 0,
    ...band, g.alpha, GAMER_OCTAVE_RMS, g.decay, g.sheets ?? 0);
}


// Shoemake uniform unit quaternion from independent PCG draws. Bake
// these matrices into WGSL constants to keep hashing out of the march.
export const OCTAVE_ROTATIONS = DUST_OCTAVES.map((_, k) => {
  const u = draw(k, 0), a = 2 * Math.PI * draw(k, 1), b = 2 * Math.PI * draw(k, 2);
  const x = Math.sqrt(1 - u) * Math.sin(a), y = Math.sqrt(1 - u) * Math.cos(a);
  const z = Math.sqrt(u) * Math.sin(b), w = Math.sqrt(u) * Math.cos(b);
  return [
    1 - 2*(y * y + z * z), 2*(x * y - z * w), 2*(x * z + y * w),
    2*(x * y + z * w), 1 - 2*(x * x + z * z), 2*(y * z - x * w),
    2*(x * z - y * w), 2*(y * z + x * w), 1 - 2*(x * x + y * y),
  ];
});
// Golden-ratio offsets per octave (tile units) so octaves never share a lattice origin.
export const OCTAVE_OFFSETS = DUST_OCTAVES.map((_, k) => [0.6180339 * (k + 1) % 1, 0.7548777 * (k + 1) % 1, 0.5698403 * (k + 1) % 1]);

/** Host shear (backtrace angle, strain) at radius r: the raster passes eddy_shear. */
export type ShearFn = (r: number) => readonly [number, number];

/** Default host shear: theta = ln R (unit strain everywhere), faded inside the core. */
export const logSpiralShear = (p: DustFieldParams): ShearFn => r => {
  const c2 = p.core * p.core, r2 = r * r;
  return [0.5 * Math.log((r2 + c2) / c2), r2 / (r2 + c2)];
};

/** Angle and strain the disc's shear gives the largest eddies at a world point. */
export function eddyShear(p: DustFieldParams, w: readonly [number, number, number], shear: ShearFn = logSpiralShear(p)): readonly [number, number] {
  const [angle, strain] = shear(Math.hypot(w[0], w[1]));
  return [angle * p.shear, strain * p.shear];
}
/** The frame of one octave (frequency over the top's), strained for its own turnover, size^(2/3): the noise of cloud/galaxy-real. */
export function eddyFrame(p: DustFieldParams, w: readonly [number, number, number], twist: readonly [number, number], frequency: number) {
  const age = Math.max(frequency, 1) ** (-2 / 3), c = Math.cos(twist[0] * age), s = Math.sin(twist[0] * age), g = twist[1] * age;
  return { q: [c * w[0] - s * w[1], s * w[0] + c * w[1], w[2] * p.vertical] as const, stretch: 0.5 * (Math.abs(g) + Math.sqrt(4 + g * g)) };
}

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
    // All levels are powers of two. Avoid allocating eight index arrays
    // per sample when measuring whole volumes.
    const x = u[0]! * n - 0.5, y = u[1]! * n - 0.5, z = u[2]! * n - 0.5;
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    const tx = x - i, ty = y - j, tz = z - k, mask = n - 1;
    for (let b = 0; b < 8; b++) {
      const ix = (i + (b & 1)) & mask, iy = (j + ((b >> 1) & 1)) & mask, iz = (k + (b >> 2)) & mask;
      const wgt = (b & 1 ? tx : 1 - tx) * (b & 2 ? ty : 1 - ty) * (b & 4 ? tz : 1 - tz);
      const base = 4 * (ix + n * (iy + n * iz));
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

/** Where a galaxy-frame point sits in the pattern: its height is taken above the warped midplane, or above a named cloud's own centre (dust-field.wgsl dust_point). */
export const dustPoint = (p: readonly [number, number, number], height: number, rise = 0): [number, number, number] => [p[0], p[1], dustRise(height, rise)];
/** Height in the pattern of a height above the plane: the same up to `rise`, then logarithmic, so structure is drawn out upwards. */
export const dustRise = (d: number, rise: number) => rise > 0 && Math.abs(d) > rise ? Math.sign(d) * rise * (1 + Math.log(Math.abs(d) / rise)) : d;
/** `rise`, kpc: about twice the molecular layer's height near the Sun. Filaments seen over edge-on discs stand .4 to 2 kpc up; that they are drawn out by this law is assumed. */
export const RISE_KPC = .16;

/** CPU twin of dust_field (dust-field.wgsl): GAMER structure filtered to the footprint. The tile argument is unused. */
export function dustField(p: DustFieldParams, _tile: TileSampler | null, world: readonly [number, number, number], footprint: number, shear?: ShearFn, g: GamerParams = gamerOf(p), drawn?: Drawn) {
  if (p.strength === 0) return 1;
  return gamerPhi(gamerSum(p, g, world, footprint, shear, drawn), g, p.ratio);
}

/** Defaults in kpc, converted to scene units. */
export function defaultDustFieldParams(kpcPerUnit: number, winding = 1): DustFieldParams {
  return {
    // The ISM density spectrum is a single power law from tens of pc up
    // to kpc scales (LMC HI: Elmegreen, Kim & Staveley-Smith 2001 ApJ 548
    // 749; M33 dust: Combes+2012 A&A 539 A67), so the field carries
    // structure from 0.35 kpc down; the arm and bar response come from the
    // gas maps above that. 0.35 kpc is the joint calibration against SFD98
    // contrast from the Sun (|b| 5-19 deg), Edenhofer face-on statistics and
    // the Polaris Flare slope (tools/gamer-cal-gpu.ts, 2026-12-16): at 0.6 kpc
    // the turbulent field alone put kpc-scale power off the plane that real
    // skies get from the arms and complexes instead.
    topPeriod: 0.35 / kpcPerUnit,
    ratio: 2,
    shear: 0.8 * Math.sign(winding || 1),
    core: 1.0 / kpcPerUnit,
    vertical: 1,
    strength: 1.0,
    regime: 1.0,
    // The random seed. From the Sun its dust depths follow SFD98 to 6%, and the fine ripple toward the centre is weakest.
    phase: [0.279, 0.916, 0.766],
  };
}
