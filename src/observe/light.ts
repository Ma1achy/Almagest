/**
 * Light in the units of the whole observing chain (docs/observe.md): photons a second, a square metre and a nanometre, for a
 * point; the same a steradian for a surface. A spectrum is one value at each of WAVES.
 */
import { exp, pow, log } from '../universe/det';

/** Wavelengths of every spectrum here, nm. */
export const WAVES: readonly number[] = Array.from({ length: 79 }, (_, i) => 320 + 10 * i);
export const STEP_NM = 10;
export type Spectrum = Float64Array;
export const spectrum = (f: (nm: number, i: number) => number): Spectrum => Float64Array.from(WAVES, f);

export const PLANCK_JS = 6.62607015e-34, LIGHT_MS = 299792458, BOLTZMANN = 1.380649e-23;
export const ARCSEC = Math.PI / 648000, DEG = Math.PI / 180;
/** Square arc seconds in a steradian. */
export const ARCSEC2_PER_SR = 1 / (ARCSEC * ARCSEC);
export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const dex = (x: number) => pow(10, x);
export const log10 = (x: number) => log(x) / Math.LN10;

/** Photon flux of a source with the same energy at every frequency, of AB magnitude 0. */
export const AB0 = spectrum(nm => 3631e-26 / (PLANCK_JS * nm * 1e-9) * 1e-9);

/** Straight lines between typed points, 0 outside them. */
export function curve(points: readonly (readonly [nm: number, value: number])[]) {
  return (nm: number) => {
    if (nm <= points[0]![0]) return nm === points[0]![0] ? points[0]![1] : 0;
    for (let i = 1; i < points.length; i++) {
      const [a, lo] = points[i - 1]!, [b, hi] = points[i]!;
      if (nm <= b) return lo + (hi - lo) * (nm - a) / (b - a);
    }
    return 0;
  };
}
const steps = (from: number, values: readonly number[]) => curve(values.map((v, i) => [from + 10 * i, v] as const));

/** Bessell 1990 (PASP 102, 1181) passbands for photons, typed from memory to about .01. `jy`: flux of magnitude 0 (Bessell and others 1998). */
export const BANDS = {
  B: { jy: 4063, through: spectrum(steps(360, [0, .03, .134, .567, .92, .978, 1, .978, .935, .853, .74, .64, .536, .424, .325, .235, .15, .095, .043, .009, 0])) },
  V: { jy: 3636, through: spectrum(steps(470, [0, .03, .163, .458, .78, .967, 1, .973, .898, .792, .684, .574, .461, .359, .27, .197, .135, .081, .045, .025, .017, .013, .009, 0])) },
  R: { jy: 3064, through: spectrum(curve([[550, 0], [560, .23], [570, .74], [580, .91], [590, .98], [600, 1], [610, .98], [620, .96], [630, .93], [640, .9], [650, .86], [660, .81], [670, .78], [680, .72], [690, .67], [700, .61], [710, .56], [720, .51], [730, .46], [740, .4], [750, .35], [800, .14], [850, .03], [900, 0]])) },
} as const;
export type BandName = keyof typeof BANDS;

/** Photons a second and a square metre through a curve. */
export function through(s: Spectrum, t: ArrayLike<number>) {
  let sum = 0;
  for (let i = 0; i < WAVES.length; i++) sum += s[i]! * t[i]!;
  return sum * STEP_NM;
}
const zero = (b: BandName) => through(AB0, BANDS[b].through) * BANDS[b].jy / 3631;
const ZERO: Record<BandName, number> = { B: zero('B'), V: zero('V'), R: zero('R') };
export const magnitude = (s: Spectrum, b: BandName = 'V') => -2.5 * log10(through(s, BANDS[b].through) / ZERO[b]);
/** The magnitude of one square arc second of a surface. */
export const surfaceMagnitude = (s: Spectrum, b: BandName = 'V') => magnitude(s, b) + 2.5 * log10(ARCSEC2_PER_SR);
/** A shape brought to a magnitude in V, as a point. */
export function ofMagnitude(shape: Spectrum, v: number): Spectrum {
  const k = dex(-.4 * v) * ZERO.V / through(shape, BANDS.V.through);
  return shape.map(x => x * k);
}
/** A shape brought to a surface brightness in V, magnitudes a square arc second. */
export const ofSurface = (shape: Spectrum, v: number): Spectrum => ofMagnitude(shape, v - 2.5 * log10(ARCSEC2_PER_SR));
export const scaled = (s: Spectrum, k: number): Spectrum => s.map(x => x * k);
export const times = (s: Spectrum, t: ArrayLike<number>): Spectrum => s.map((x, i) => x * t[i]!);
export function add(into: Spectrum, s: Spectrum, k = 1): Spectrum { for (let i = 0; i < into.length; i++) into[i]! += k * s[i]!; return into; }

/** Photon spectrum of a black body, any scale. */
export const blackBody = (kelvin: number): Spectrum => spectrum(nm => {
  const x = PLANCK_JS * LIGHT_MS / (nm * 1e-9 * BOLTZMANN * kelvin);
  return pow(550 / nm, 4) / (exp(x) - 1);
});
export const SUNLIGHT = blackBody(5772);
const colours = Array.from({ length: 60 }, (_, i) => { const kelvin = 1800 * pow(25, i / 59), s = blackBody(kelvin); return { kelvin, bv: magnitude(s, 'B') - magnitude(s) }; });
/** The black body that has a star's measured B - V: it stands in for the star's spectrum, without lines. */
export function kelvinOf(bv: number) {
  for (let i = 1; i < colours.length; i++) {
    const a = colours[i - 1]!, b = colours[i]!;
    if (bv >= b.bv) return bv >= a.bv ? a.kelvin : a.kelvin * pow(b.kelvin / a.kelvin, (a.bv - bv) / (a.bv - b.bv));
  }
  return colours.at(-1)!.kelvin;
}
/** Narrow lines as light in the 10 nm cells they fall in, shared between the two nearest: [nm, strength]. */
export function lines(list: readonly (readonly [nm: number, photons: number])[]): Spectrum {
  const s = spectrum(() => 0);
  for (const [nm, photons] of list) {
    const x = (nm - WAVES[0]!) / STEP_NM, i = Math.floor(x);
    if (i < 0 || i + 1 >= s.length) continue;
    s[i]! += photons * (1 - x + i) / STEP_NM; s[i + 1]! += photons * (x - i) / STEP_NM;
  }
  return s;
}
/** One rayleigh, 1e10 photons a second from each square metre's column in all directions, as brightness a steradian. */
export const RAYLEIGH = 1e10 / (4 * Math.PI);
/** Luminance of V surface brightness, cd/m2 (Bessell zero point; 22.0 is .17 mcd/m2). */
export const luminance = (v: number) => 1.08e5 * dex(-.4 * v);
