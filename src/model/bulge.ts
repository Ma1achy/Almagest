/**
 * The natural bulge (ADR 0076). v21 draws every bulge as one Hernquist sphere, flattened by
 * `bulgeFlat`: a classical bulge and a disc-like pseudo-bulge come out alike. `bulgeAuto` (0 in
 * `DEF`, so the core, the goldens and the vectors stay v21's; 1 on the page) draws it from a
 * Sérsic law instead, deprojected to 3D (Prugniel and Simien 1997), whose index `n` follows the
 * galaxy: steep and centrally concentrated for a big round bulge (n up to 4, the de Vaucouleurs
 * law), shallow and nearly exponential for a small or flat one (n down to 1, a pseudo-bulge).
 * An explicit `sersicN` always wins. The 3D half-mass radius stays the Hernquist one, (1 + √2)·a
 * (1.35 times the projected half-light radius `BULGE_RE`, whatever the index), so the bulge keeps
 * its size and only its profile changes.
 *
 * It reads only the model's parameters, so an orbit or a zoom leaves the model alone (ADR 0010).
 */
import type { Params } from '../core/params';
import { Draws } from '../core/rng';
import { Stream } from '../core/streams';

/**
 * The projected half-light radius of the Sérsic bulge, in units of the Hernquist scale `a`:
 * (1 + √2) / 1.35. The kernels carry the same number (1.788).
 */
export const BULGE_RE = (1 + Math.SQRT2) / 1.35;

/** Whether `mergerLit` (ADR 0131) draws this parameter set's galaxy as an elliptical by the literature. */
export const isLitElliptical = (P: Params): boolean => P.mergerLit > 0 && P.bulge >= 0.95;

/**
 * `mergerLit`: an elliptical's absolute B magnitude. From an explicit Sérsic index by Graham &
 * Guzmán's (2003) M_B = −9.4 log n − 14.3, otherwise from its size: `bulgeSize` 0.2 → −16 to 1.4 → −22.
 */
export function ellipticalMB(P: Params): number {
  if (P.sersicN > 0) return -9.4 * Math.log10(P.sersicN) - 14.3;
  return -16 - (6 * (Math.max(0.2, Math.min(1.4, P.bulgeSize)) - 0.2)) / 1.2;
}

/**
 * `mergerLit`: the brightest ellipticals are slow rotators, rounder than intrinsic b/a 0.6 (ATLAS3D:
 * slow rotators q = 0.63 ± 0.09, Weijmans et al. 2014; they dominate above about 10^11.25 M☉,
 * M_B ≲ −21, Emsellem et al. 2011), and none is flatter than E7 (0.3).
 */
export const GIANT_MB = -21;
export function ellipticalFlat(P: Params): number {
  const floor = ellipticalMB(P) <= GIANT_MB ? 0.6 : 0.3;
  return Math.max(floor, P.bulgeFlat);
}

/**
 * `mergerLit`: a core or a cusp (Lauer et al. 2007): core galaxies dominate the bright end and
 * power-law ones the faint, with a rapid change over −22 < M_V < −20 (M_V = M_B − 0.95 for an
 * elliptical's B − V). Inside the break radius a core's density falls as r^−γ with γ = 0.1 (core:
 * γ < 0.3; Lauer et al. 1995); a cusp keeps the Sérsic law's own steep slope. The break radius is
 * 0.03 of the half-light radius (break radii of 10–500 pc against R_e of a few to 30 kpc). Which side
 * of the change a galaxy falls is one draw on its own `parts` counter (70).
 */
export const CORE_GAMMA = 0.1;

/**
 * The series S(x) = Σ_{j<24} x^j / ((k+1)…(k+j)) of the lower incomplete gamma, P(k, x) ∝ x^k e^−x
 * S(x), summed in f32 as the stipple kernels sum it (WGSL core_series): a core's share of mass.
 */
export function coreSeries(x: number, k: number): number {
  const f = Math.fround;
  let t = f(1);
  let sum = f(1);
  for (let j = 1; j < 24; j++) {
    t = f(f(t * x) / f(k + j));
    sum = f(sum + t);
  }
  return sum;
}
export const CORE_RB = 0.03;
export function ellipticalHasCore(P: Params): boolean {
  const mV = ellipticalMB(P) - 0.95;
  const pCore = Math.max(0, Math.min(1, (-20 - mV) / 2));
  return new Draws(P.seed >>> 0, Stream.parts, 70).f32() < pCore;
}

/**
 * `mergerLit`: the isophotes' a4/a, a few per cent (Bender et al. 1989): boxy (a4 < 0) for the
 * bright, slowly rotating ellipticals (M_B ≲ −21), disky (a4 > 0) for the fainter ones, mixed in
 * between. +0.02 at M_B −19.5 and fainter, falling linearly to −0.015 at −21.5 and brighter.
 */
export function ellipticalA4(P: Params): number {
  const t = Math.max(0, Math.min(1, (-19.5 - ellipticalMB(P)) / 2));
  return 0.02 - 0.035 * t;
}

/** The Sérsic index of the bulge for a parameter set (not used when `bulgeAuto` is off). */
export function bulgeIndex(P: Params): number {
  // `mergerLit` (ADR 0131): an elliptical's index follows its luminosity, not its shape (Graham &
  // Guzmán 2003): the bulge size stands for it, 0.2 → M_B −16 (n ≈ 1.6) to 1.4 → −22 (n ≈ 6.6)
  if (!(P.sersicN > 0) && isLitElliptical(P)) {
    return Math.max(0.7, Math.min(6, Math.pow(10, -(ellipticalMB(P) + 14.3) / 9.4)));
  }
  const n =
    P.sersicN > 0
      ? P.sersicN
      : 1 +
        3 * Math.sqrt(Math.max(0, Math.min(1, P.bulge))) * Math.max(0, Math.min(1, P.bulgeFlat));
  return Math.max(0.7, Math.min(6, n));
}

/** The Prugniel–Simien density slope `p` of a deprojected Sérsic law of index `n`. */
export function psSlope(n: number): number {
  return 1 - 0.6097 / n + 0.05463 / (n * n);
}

/** The Sérsic `b` for the deprojected law (Lima Neto et al. 1999). */
export function psB(n: number): number {
  return 2 * n - 1 / 3 + 0.009876 / n;
}

/** Whether the bulge of a parameter set is drawn from the Sérsic law (a smooth galaxy has its own). */
export function bulgeIsSersic(P: Params): boolean {
  return P.bulgeAuto > 0 && !(P.sersicN > 0 && P.bulge >= 0.95);
}
