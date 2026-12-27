// Dust composition as data: one R_V-dependent extinction curve family
// (Fitzpatrick 1999), Draine 2003 albedo and HG asymmetry at R_V 3.1, 4.0
// and 5.5, a density-driven R_V (grain growth) and a metallicity-driven PAH
// fraction. The volume calls `dust_optics` (dust-composition.wgsl) per
// sample with coefficients packed here once per band set, so every mode
// shares one code path: only the band wavelengths differ.
import optics from '../data/light/dust-optics.json';

const P = optics.params;
type Anchor = [number, number, number, number];

/** Fitzpatrick 1999 UV branch, A(x)/E(B-V), x in 1/um (valid x >= 3.7). */
function f99UV(x: number, rV: number) {
  const { x0, gamma, c3, c4, c2: c2c, c1: c1c } = P.f99UV.value;
  const c2 = c2c[0]! + c2c[1]! / rV;
  const c1 = c1c[0]! + c1c[1]! * c2;
  const d = x * x / ((x * x - x0 * x0) ** 2 + x * x * gamma * gamma);
  const f = x >= 5.9 ? 0.5392 * (x - 5.9) ** 2 + 0.05644 * (x - 5.9) ** 3 : 0;
  return c1 + c2 * x + c3 * d + c4 * f + rV;
}

/** Not-a-knot cubic spline through (xs, ys) (as scipy CubicSpline), evaluated at x. */
function spline(xs: number[], ys: number[], x: number) {
  const n = xs.length;
  const h = xs.slice(1).map((v, i) => v - xs[i]!);
  // Unknown second derivatives m_i; dense solve (n is 9).
  const A = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const b = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    A[i]![i - 1] = h[i - 1]!; A[i]![i] = 2 * (h[i - 1]! + h[i]!); A[i]![i + 1] = h[i]!;
    b[i] = 6 * ((ys[i + 1]! - ys[i]!) / h[i]! - (ys[i]! - ys[i - 1]!) / h[i - 1]!);
  }
  // Not-a-knot: third derivative continuous at x1 and x_{n-2}.
  A[0]![0] = h[1]!; A[0]![1] = -(h[0]! + h[1]!); A[0]![2] = h[0]!;
  A[n - 1]![n - 3] = h[n - 2]!; A[n - 1]![n - 2] = -(h[n - 3]! + h[n - 2]!); A[n - 1]![n - 1] = h[n - 3]!;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[p]![c]!)) p = r;
    [A[c], A[p]] = [A[p]!, A[c]!]; [b[c], b[p]] = [b[p]!, b[c]!];
    for (let r = c + 1; r < n; r++) {
      const f = A[r]![c]! / A[c]![c]!;
      for (let k = c; k < n; k++) A[r]![k]! -= f * A[c]![k]!;
      b[r]! -= f * b[c]!;
    }
  }
  const m = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r]!;
    for (let k = r + 1; k < n; k++) s -= A[r]![k]! * m[k]!;
    m[r] = s / A[r]![r]!;
  }
  let i = 0;
  while (i < n - 2 && x > xs[i + 1]!) i++;
  const t = x - xs[i]!, u = xs[i + 1]! - x, hi = h[i]!;
  return (m[i]! * u ** 3 + m[i + 1]! * t ** 3) / (6 * hi)
    + (ys[i]! / hi - m[i]! * hi / 6) * u + (ys[i + 1]! / hi - m[i + 1]! * hi / 6) * t;
}

/** Fitzpatrick 1999 A(lambda)/E(B-V) for R_V in [2, 6]. */
export function f99(lamUm: number, rV: number) {
  const x = 1 / Math.min(Math.max(lamUm, 0.1), 1e4);
  if (x >= 1 / 0.27) return f99UV(x, rV);
  const anchors = P.f99Anchors.value as Anchor[];
  const xs = [...anchors.map(a => a[0]), 1 / 0.27, 1 / 0.26];
  const ys = [...anchors.map(([, a, b, c]) => a + b * rV + c * rV * rV), f99UV(1 / 0.27, rV), f99UV(1 / 0.26, rV)];
  return spline(xs, ys, x);
}

/** A(lambda)/A(V) at R_V, normalised at 0.55 um so tau_V is unchanged by R_V. */
export const f99Relative = (lamUm: number, rV: number) => f99(lamUm, rV) / f99(0.55, rV);

function draine(key: 'albedo' | 'g', lamUm: number, rV: number) {
  const t = P.draineOptics.value;
  const lam = t.lambdaUm, rows = t[key];
  const l = Math.log(Math.min(Math.max(lamUm, lam[0]!), lam[lam.length - 1]!));
  let i = 0;
  while (i < lam.length - 2 && l > Math.log(lam[i + 1]!)) i++;
  const u = (l - Math.log(lam[i]!)) / (Math.log(lam[i + 1]!) - Math.log(lam[i]!));
  // Interpolate linearly in 1 / R_V, as extinction laws are.
  const inv = 1 / Math.min(Math.max(rV, 3.1), 5.5);
  const r = t.rV;
  let j = 0;
  while (j < r.length - 2 && inv < 1 / r[j + 1]!) j++;
  const v = (1 / r[j]! - inv) / (1 / r[j]! - 1 / r[j + 1]!);
  const at = (row: number[]) => row[i]! + u * (row[i + 1]! - row[i]!);
  return (1 - v) * at(rows[j]!) + v * at(rows[j + 1]!);
}
export const draineAlbedo = (lamUm: number, rV: number) => draine('albedo', lamUm, rV);
export const draineG = (lamUm: number, rV: number) => draine('g', lamUm, rV);

/** R_V from the local hydrogen density: diffuse value, rising by grain growth in dense gas. */
export function rVFromDensity(nH: number) {
  const [lo, hi] = P.rVDensityLog10nH.value as [number, number];
  const x = Math.min(Math.max((Math.log10(Math.max(nH, 1e-6)) - lo) / (hi - lo), 0), 1);
  return P.rVDiffuse.value + (P.rVDense.value - P.rVDiffuse.value) * x * x * (3 - 2 * x);
}

/** PAH mass fraction from 12 + log(O/H) (smooth step over 0.2 dex), times an ionised-gas survival factor. */
export function qPAH(oh: number, ionised = 0) {
  const q = P.qPAH.value;
  const x = Math.min(Math.max((oh - q.breakOH + 0.1) / 0.2, 0), 1);
  return (q.low + (q.high - q.low) * x * x * (3 - 2 * x)) * (1 - Math.min(Math.max(ionised, 0), 1));
}

// Nodes for the per-band fit X(R_V) = A + B (1 / R_V - 1 / R_V0).
const NODES = [2.5, 3.1, 4.0, 5.5];
const INV0 = 1 / 3.1;

function fitB(f: (rV: number) => number) {
  const a = f(3.1);
  let num = 0, den = 0;
  for (const r of NODES) {
    const d = 1 / r - INV0;
    num += d * (f(r) - a);
    den += d * d;
  }
  return num / den;
}

export const DUST_COMPOSITION_FLOATS = 36;

/**
 * Per-band coefficients for dust-composition.wgsl (8 vec4).
 *
 * kExt are the pipeline's band extinction ratios at R_V 3.1 (renderer
 * `compiledLut.kExt`), kept exactly at R_V 3.1; F99 gives their R_V slope at
 * each channel's rest-frame effective wavelength. Albedo and g scale the
 * current Draine 2003 values (user omega_V, g_V) by the table ratio, so R_V
 * 3.1 reproduces today's pipeline.
 */
export function dustCompositionUniform(opts: {
  kExt: readonly [number, number, number];
  restLambdaUm: readonly [number, number, number];
  albedo: readonly [number, number, number];
  g: readonly [number, number, number];
  kpcPerUnit: number;
  /** 12 + log(O/H) at R = 0 and its gradient per kpc, from makers/galaxy/physics/gas/light/metallicity.ts oh12 (linear inside 1.2 R25). */
  oh0: number;
  ohGradPerKpc: number;
}) {
  const u = new Float32Array(DUST_COMPOSITION_FLOATS);
  for (let c = 0; c < 3; c++) {
    const lam = opts.restLambdaUm[c]!;
    const k0 = opts.kExt[c]!;
    u[c] = k0;
    u[4 + c] = fitB(r => k0 * f99Relative(lam, r) / f99Relative(lam, 3.1));
    const a0 = opts.albedo[c]!, g0 = opts.g[c]!;
    u[8 + c] = a0;
    u[12 + c] = fitB(r => a0 * draineAlbedo(lam, r) / draineAlbedo(lam, 3.1));
    u[16 + c] = g0;
    u[20 + c] = fitB(r => g0 * draineG(lam, r) / draineG(lam, 3.1));
  }
  const [lo, hi] = P.rVDensityLog10nH.value as [number, number];
  u.set([P.rVDiffuse.value, P.rVDense.value, lo, hi], 24);
  // tau_V per scene unit per cm^-3, metallicity at the centre and its gradient per scene unit.
  u.set([P.tauVPerKpcPerNH.value * opts.kpcPerUnit, opts.oh0, opts.ohGradPerKpc * opts.kpcPerUnit, P.qPAH.value.breakOH], 28);
  u.set([P.qPAH.value.low, P.qPAH.value.high, 0, 0], 32);
  return u;
}
