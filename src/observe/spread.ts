/**
 * How a point spreads over the pixels: diffraction by the true shape of the opening, seeing, the lens's own blur, focus, tracking,
 * trail and the pixel's own size, all multiplied as frequencies and turned into light in each pixel at once.
 */
import { fft2dInPlace } from '../engine/camera/camera-optics';
import { ARCSEC, DEG, WAVES, type Spectrum } from './light';
import { seeingAt } from './air';
import type { Gear, Optics } from './gear';

/** Finer steps in each pixel: a star may fall anywhere in one. */
export const FINE = 4;
export interface Spread {
  /** Pixels from the middle to the edge. */
  radius: number;
  /** Light in the pixel (x, y) from a star at (fx, fy) quarter pixels right of and below the middle of pixel 0. Sums to 1. */
  at(x: number, y: number, fx: number, fy: number): number;
  /** Pixels that would hold the same noise: 1 / sum of squares, mean over where the star falls. */
  noisePixels: number;
  /** Largest share in one pixel, star in its middle. */
  peak: number;
  /** Light within r pixels of the middle, going round. */
  within(r: number): number;
}
const J1 = (x: number) => { // Abramowitz and Stegun 9.4.4 and 9.4.6
  const a = Math.abs(x);
  if (a < 3) { const t = (x / 3) ** 2; return x * (.5 + t * (-.56249997 + t * (.21093573 + t * (-.03954289 + t * (.00443319 + t * (-.00031761 + t * .00001109)))))); }
  const t = 3 / a, f = .79788456 + t * (.00000156 + t * (.01659667 + t * (.00017105 + t * (-.00249511 + t * (.00113653 - t * .00020033))))), p = a - 2.35619449 + t * (.12499612 + t * (.0000565 + t * (-.00637879 + t * (.00074348 + t * (.00079824 - t * .00029166)))));
  return Math.sign(x) * f * Math.cos(p) / Math.sqrt(a);
};
const sinc = (x: number) => x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);

const OPEN = 128, PAD = 256;
/** Overlap of the opening with itself, shifted: what diffraction leaves of each frequency. */
function overlap(o: Optics) {
  const re = new Float64Array(PAD * PAD), im = new Float64Array(PAD * PAD), e = o.obstruction ?? 0, sub = 3;
  for (let j = 0; j < OPEN; j++) for (let i = 0; i < OPEN; i++) {
    let open = 0;
    for (let q = 0; q < sub; q++) for (let p = 0; p < sub; p++) {
      const x = 2 * (i + (p + .5) / sub) / OPEN - 1, y = 2 * (j + (q + .5) / sub) / OPEN - 1, r = Math.hypot(x, y);
      if (r > 1 || r < e) continue;
      let ok = true;
      if (o.blades) { const n = o.blades.count, w = 2 * Math.PI / n; let a = (Math.atan2(y, x) - (o.blades.turnDeg ?? 0) * DEG) % w; if (a < 0) a += w; ok = r * Math.cos(a - w / 2) <= Math.cos(w / 2); }
      if (ok && o.vanes) for (let v = 0; v < o.vanes.count; v++) {
        const a = (o.vanes.turnDeg ?? 0) * DEG + 2 * Math.PI * v / o.vanes.count;
        if (x * Math.cos(a) + y * Math.sin(a) > 0 && Math.abs(-x * Math.sin(a) + y * Math.cos(a)) < o.vanes.widthM / o.apertureM) { ok = false; break; }
      }
      open += ok ? 1 : 0;
    }
    re[j * PAD + i] = open / (sub * sub);
  }
  fft2dInPlace(re, im, PAD);
  for (let i = 0; i < re.length; i++) { re[i] = re[i]! * re[i]! + im[i]! * im[i]!; im[i] = 0; }
  fft2dInPlace(re, im, PAD, true);
  const top = re[0]!, step = o.apertureM / OPEN;
  return (xM: number, yM: number) => {
    const x = xM / step, y = yM / step;
    if (Math.hypot(x, y) >= OPEN) return 0;
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, read = (a: number, b: number) => re[((b % PAD) + PAD) % PAD * PAD + ((a % PAD) + PAD) % PAD]!;
    return ((1 - v) * ((1 - u) * read(i, j) + u * read(i + 1, j)) + v * ((1 - u) * read(i, j + 1) + u * read(i + 1, j + 1))) / top;
  };
}
export interface SpreadInput {
  gear: Gear;
  /** Electrons by wavelength: says which wavelengths count. */
  weight: Spectrum;
  /** Seeing straight up at 500 nm, arc seconds; 0 in space. */
  seeing: number; airMass: number;
  /** Movement of the star over the sensor during one exposure, pixels right and down. */
  trail?: readonly [number, number];
  /** Pixels across, a power of 2. Wide enough for the trail. */
  size?: number;
}
export function spreadOf({ gear, weight, seeing, airMass, trail = [0, 0], size = 64 }: SpreadInput): Spread {
  const o = gear.optics, p = gear.sensor.pixelUm, n = size * FINE, re = new Float64Array(n * n), im = new Float64Array(n * n), kept = overlap(o);
  // Up to seven wavelengths, spread by their share of the electrons.
  const total = weight.reduce((a, b) => a + b, 0), waves: [nm: number, share: number][] = [];
  for (let k = 0, i = 0, sum = 0; k < 7; k++) {
    let share = 0, mean = 0;
    for (; i < weight.length && (sum < (k + 1) / 7 * total || k === 6); i++) { share += weight[i]!; mean += weight[i]! * WAVES[i]!; sum += weight[i]!; }
    if (share > 0) waves.push([mean / share, share / total]);
  }
  const wander = Math.hypot(o.blurUm, (gear.mount.errorArcsec ?? 0) * ARCSEC * o.focalM * 1e6), disc = o.defocusUm ?? 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const fx = (i < n / 2 ? i : i - n) / (size * p), fy = (j < n / 2 ? j : j - n) / (size * p), f = Math.hypot(fx, fy);
    let still = Math.exp(-2 * (Math.PI * wander * f) ** 2) * sinc(fx * p) * sinc(fy * p) * sinc((fx * trail[0] + fy * trail[1]) * p);
    if (disc && f) still *= 2 * J1(Math.PI * disc * f) / (Math.PI * disc * f);
    if (Math.abs(still) < 1e-9) continue;
    let sum = 0;
    for (const [nm, share] of waves) {
      const s = nm * 1e-9 * o.focalM * 1e6; // metres in the opening for one cycle a micrometre
      const air = seeing > 0 ? Math.exp(-3.44 * (s * f * seeingAt(seeing, airMass, nm) * ARCSEC / (.976 * nm * 1e-9)) ** (5 / 3)) : 1;
      if (air > 1e-9) sum += share * air * kept(s * fx, s * fy);
    }
    re[j * n + i] = still * sum;
  }
  fft2dInPlace(re, im, n, true);
  // One pixel holds the value at its middle: its own size is already in. Bring the sum over pixels to 1.
  let all = 0;
  for (let i = 0; i < re.length; i++) { if (re[i]! < 0) re[i] = 0; all += re[i]!; }
  const k = FINE * FINE / all;
  for (let i = 0; i < re.length; i++) re[i]! *= k;
  const radius = size / 2 - 1, at = (x: number, y: number, fx: number, fy: number) => re[((y * FINE - fy + n) % n) * n + ((x * FINE - fx + n) % n)]!;
  let squares = 0;
  for (let i = 0; i < re.length; i++) squares += re[i]! * re[i]!;
  return {
    radius, at, noisePixels: FINE * FINE / squares, peak: re[0]!,
    within(r) { let sum = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (Math.hypot(i < n / 2 ? i : i - n, j < n / 2 ? j : j - n) <= r * FINE) sum += re[j * n + i]!; return sum / (FINE * FINE); },
  };
}
/** Full width at half height across x, pixels. */
export function widthOf(s: Spread) {
  let last = s.at(0, 0, 0, 0);
  const half = last / 2;
  for (let i = 1; i < s.radius * FINE; i++) { const x = Math.ceil(i / FINE), v = s.at(x, 0, x * FINE - i, 0); if (v < half) return 2 * (i - 1 + (last - half) / (last - v)) / FINE; last = v; }
  return 2 * s.radius;
}
