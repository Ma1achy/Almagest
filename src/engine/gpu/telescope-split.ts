import { fft2dInPlace } from '../camera/camera-optics';
import type { Kernel } from '../camera/observe/psf';

// A sharp PSF is a compact core on faint, smooth wings. Convolve the core as
// a few native taps and the rest on cells of two pixels:
//
//   image = core * scene + up( coarse * down(scene) )
//
// `down` shares each pixel between its two nearest cells per axis (3/4, 1/4)
// and `up` is the matching linear interpolation, so both carry the response
// u(f) = (3 cos(pi f) + cos(3 pi f)) / 4 and flux is conserved exactly.
export type SplitKernel = {
  /** Weights of the core's symmetry orbits: centre, side, corner, (2,0), (2,1), (2,2), and for 7x7 taps (3,0) to (3,3). */
  core: number[];
  /** The wing on cells of two pixels. It sums to the kernel's flux less the core's. */
  coarse: Kernel;
  /** RMS error over all source positions, relative to the kernel's own RMS. */
  error: number;
};

const ORBITS = [[0, 0], [0, 1], [1, 1], [0, 2], [1, 2], [2, 2], [0, 3], [1, 3], [2, 3], [3, 3]] as const;
const orbits = (reach: number) => ORBITS.filter(([, b]) => b <= reach);
type Basis = { n: number; pass: Float64Array; norm: Float64Array; taps: Float64Array[]; reduced: Float64Array[]; gram: number[][] };
const bases = new Map<string, Basis>();

// Everything that does not depend on the kernel. Spectra are real and even.
function basis(n: number, reach: number): Basis {
  const key = `${n}:${reach}`, known = bases.get(key);
  if (known) return known;
  const m = n / 2, cos = Float64Array.from({ length: n }, (_, k) => Math.cos(2 * Math.PI * k / n));
  const u = Float64Array.from({ length: n }, (_, k) => {
    const f = Math.min(k, n - k) / n;
    return ((3 * Math.cos(Math.PI * f) + Math.cos(3 * Math.PI * f)) / 4) ** 2;
  });
  const pass = new Float64Array(n * n), norm = new Float64Array(m * m);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const v = u[y]! * u[x]!;
      pass[y * n + x] = v;
      norm[(y % m) * m + x % m]! += v;
    }
  const taps = orbits(reach).map(([a, b]) => {
    const t = new Float64Array(n * n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const c = (i: number, k: number) => (i ? 2 : 1) * cos[(i * k) % n]!;
        t[y * n + x] = c(a, y) * c(b, x) + (a === b ? 0 : c(b, y) * c(a, x));
      }
    return t;
  });
  const out: Basis = { n, pass, norm, taps, reduced: [], gram: [] };
  out.reduced = taps.map(t => reduce(out, t));
  out.gram = taps.map((a, i) => taps.map((b, j) => dot(a, b) - dot(out.reduced[i]!, out.reduced[j]!)));
  bases.set(key, out);
  return out;
}

// The part of a spectrum the coarse grid can carry, folded onto its bins.
function reduce({ n, pass, norm }: Basis, t: Float64Array) {
  const m = n / 2, out = new Float64Array(m * m);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) out[(y % m) * m + x % m]! += pass[y * n + x]! * t[y * n + x]!;
  for (let i = 0; i < out.length; i++) out[i]! /= norm[i]!;
  return out;
}

function dot(a: Float64Array, b: Float64Array) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
}

function solve(gram: number[][], rhs: number[]) {
  const a = gram.map((row, i) => [...row, rhs[i]!]), n = rhs.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(a[j]![i]!) > Math.abs(a[p]![i]!)) p = j;
    [a[i], a[p]] = [a[p]!, a[i]!];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const f = a[j]![i]! / a[i]![i]!;
      for (let k = i; k <= n; k++) a[j]![k]! -= f * a[i]![k]!;
    }
  }
  return a.map((row, i) => row[n]! / row[i]!);
}

/**
 * Least squares over every frequency pair the cell grid mixes, so the error is
 * the mean over all source positions. For a given core the best wing is known in
 * closed form per frequency, which leaves a small system for the core. `reach` is
 * its half-width: 2, or 3 for a PSF some 3 to 5 pixels wide, too wide for 5x5 taps
 * and too narrow for cells alone. A 3x3 core would do for the default camera's error, but its wing goes negative on the
 * faint rings, which shows around the brightest stars.
 * The core is even in x and y. The wing carries any asymmetry it can resolve.
 */
export function splitSharpKernel(kernel: Kernel, reach = 2): SplitKernel {
  const r = kernel.radius, side = 2 * r + 1, n = Math.max(128, 2 ** Math.ceil(Math.log2(2.5 * r + 16)));
  const b = basis(n, reach), m = n / 2;
  const re = new Float64Array(n * n), im = new Float64Array(n * n);
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) re[((y + n) % n) * n + (x + n) % n] = kernel.flux[(y + r) * side + x + r]!;
  fft2dInPlace(re, im, n);
  const reduced = reduce(b, re), odd = reduce(b, im);
  const core = solve(b.gram, b.taps.map((t, i) => dot(t, re) - dot(b.reduced[i]!, reduced)));
  // The wing's spectrum, divided by the remaining norm of up and down.
  const wing = reduced.map((v, i) => (v - core.reduce((s, c, k) => s + c * b.reduced[k]![i]!, 0)) / b.norm[i]!);
  const wingIm = odd.map((v, i) => v / b.norm[i]!);
  const energy = dot(re, re) + dot(im, im);
  const residual = energy - dot(reduced, reduced) - dot(odd, odd)
    - core.reduce((s, c, i) => s + c * (dot(b.taps[i]!, re) - dot(b.reduced[i]!, reduced)), 0);
  fft2dInPlace(wing, wingIm, m, true);
  const radius = Math.min(m / 2 - 1, Math.ceil(r / 2) + 2), w = 2 * radius + 1;
  const flux = new Float64Array(w * w);
  for (let y = -radius; y <= radius; y++)
    for (let x = -radius; x <= radius; x++) flux[(y + radius) * w + x + radius] = wing[((y + m) % m) * m + (x + m) % m]!;
  // Cropping loses a trace of the wing. Keep the total flux exact.
  const total = kernel.flux.reduce((a, v) => a + v, 0);
  const inCore = orbits(reach).reduce((sum, [a, b], i) => sum + (b === 0 ? 1 : a === 0 || a === b ? 4 : 8) * core[i]!, 0);
  const gain = (total - inCore) / flux.reduce((a, v) => a + v, 0);
  for (let i = 0; i < flux.length; i++) flux[i]! *= gain;
  return { core, coarse: { radius, flux }, error: Math.sqrt(Math.max(0, residual) / energy) };
}

/**
 * Halvings of the grid that a seeing disc of this FWHM (pixels) survives. At
 * 3.75 cells per FWHM the atmosphere passes 5e-5 at the cells' Nyquist frequency.
 */
export function seeingLevels(fwhm: number) {
  return Math.max(0, Math.min(4, Math.floor(Math.log2(fwhm / 3.75))));
}

/**
 * Turn a PSF integrated over cells of 2^levels pixels into the kernel for
 * `levels` steps of down and up with no core. It divides out the response of
 * both chains and of the cell, and keeps that of the native pixel.
 */
export function cellKernel({ flux, radius }: Kernel, levels: number): Kernel {
  const d = 2 ** levels, reach = 16, m = 256;
  const u = (f: number) => (3 * Math.cos(Math.PI * f) + Math.cos(3 * Math.PI * f)) / 4;
  const chain = (f: number) => {
    let v = 1;
    for (let l = 0; l < levels; l++) v *= u(2 ** l * f);
    return v * v;
  };
  const sinc = (f: number) => f ? Math.sin(Math.PI * f) / (Math.PI * f) : 1;
  const gain = Float64Array.from({ length: m / 2 + 1 }, (_, k) => {
    const cell = k / m;
    let norm = 0;
    for (let j = 0; j < d; j++) norm += chain((cell + j) / d);
    return chain(cell / d) / norm ** 2 * sinc(cell / d) / sinc(cell);
  });
  // The same even filter on both axes, as a short windowed series.
  const taps = Float64Array.from({ length: reach + 1 }, (_, x) => {
    let v = gain[0]! + (x % 2 ? -1 : 1) * gain[m / 2]!;
    for (let k = 1; k < m / 2; k++) v += 2 * gain[k]! * Math.cos(2 * Math.PI * k * x / m);
    return v / m * (.5 + .5 * Math.cos(Math.PI * x / (reach + 1)));
  });
  const sum = taps.reduce((a, v, x) => a + (x ? 2 : 1) * v, 0);
  const side = 2 * radius + 1, rows = new Float64Array(side * side), out = new Float64Array(side * side);
  const filter = (src: Float64Array, dst: Float64Array, stride: number, across: number) => {
    for (let line = 0; line < side; line++)
      for (let i = 0; i < side; i++) {
        let v = taps[0]! * src[line * across + i * stride]!;
        for (let x = 1; x <= reach; x++) {
          if (i >= x) v += taps[x]! * src[line * across + (i - x) * stride]!;
          if (i + x < side) v += taps[x]! * src[line * across + (i + x) * stride]!;
        }
        dst[line * across + i * stride] = v / sum;
      }
  };
  filter(flux, rows, 1, side);
  filter(rows, out, side, 1);
  const total = flux.reduce((a, v) => a + v, 0), kept = out.reduce((a, v) => a + v, 0);
  for (let i = 0; i < out.length; i++) out[i]! *= total / kept;
  return { radius, flux: out };
}
