import { KAPPA_D } from './gas/metallicity';
import type { AnalyticDiscGas } from './gas/gas-field';
import { verticalAt } from './gas/vertical';

export function columnSamples(dust: number, limit: number, exact: boolean, gas: boolean) {
  // source: the original dust column activation curve in fractal-dust.ts and s0-dust.ts.
  const fraction = exact ? 1 : Math.pow(Math.min(dust / .22, 1), .55);
  const effective = fraction * limit;
  const count = exact || gas ? limit : Math.min(limit, Math.ceil(effective));
  return { fraction, effective, count };
}

// Both raster and volume measure peak optical depth along the shortest
// principal axis. The integrated column is invariant under rotation.
export function columnArea(sx: number, sy: number, sz: number) {
  return (sx * sy * sz) / Math.min(sx, sy, sz);
}

export function sourceTau(massDust: number, sx: number, sy: number, sz: number, kpcPerUnit: number) {
  return KAPPA_D * massDust / (2 * Math.PI * columnArea(sx, sy, sz) * (1000 * kpcPerUnit) ** 2);
}

// Positive nodes and weights for 16-point Gauss–Legendre quadrature.
const nodes = [
  [.09501250983763744, .1894506104550685], [.2816035507792589, .1826034150449236],
  [.4580167776572274, .16915651939500254], [.6178762444026438, .14959598881657673],
  [.755404408355003, .12462897125553388], [.8656312023878318, .09515851168249278],
  [.9445750230732326, .06225352393864789], [.9894009349916499, .02715245941175409],
] as const;

export function sandwich(tau: number, zeta: number) {
  if (tau <= 0) return 1;
  let escape = 0;
  for (const [node, weight] of nodes) for (const sign of [-1, 1]) {
    const depth = 2 * tau / (1 + sign * node);
    escape += weight * ((1 - zeta) / 2 * (1 + Math.exp(-depth)) - zeta * Math.expm1(-depth) / depth);
  }
  return escape / 2;
}

export function absorbedLuminosity(annuli: Float64Array, field: AnalyticDiscGas) {
  const t = field.tables;
  let absorbed = 0, radial = 0, vertical = 0;
  for (const [i, a] of t.rings.entries()) {
    const v = verticalAt(t.vertical, a.r);
    const ep = t.ep * t.dustMass * a.mH2 / t.mH2;
    const dust = (1 - t.ep) * a.dg * (a.mHI + a.mH2) + ep;
    const moment = (1 - t.ep) * a.dg * (a.mHI * v.HI.mean + a.mH2 * v.H2.mean) + ep * 1000 * t.epHeight;
    const tau = KAPPA_D * dust / (Math.PI * 1e6 * (a.hi ** 2 - a.lo ** 2));
    const zeta = dust ? Math.min(1, moment / (dust * t.vertical.hStarPc)) : 0;
    absorbed += annuli[i]! * (1 - sandwich(tau, zeta));
    radial += dust * a.r;
    vertical += moment;
  }
  const norm = t.dustMass * t.kpcPerUnit || 1;
  return { absorbed, hR: radial / (2 * norm), hZ: vertical / (1000 * norm) };
}
