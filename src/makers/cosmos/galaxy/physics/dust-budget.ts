import * as det from '../../../../core/math/det';
import { KAPPA_D } from './gas/light/metallicity';
import type { AnalyticDiscGas } from './gas/field';
import { verticalAt } from './gas/flow/vertical';
import { dustIrLuminosity, equilibriumDustKelvin } from './dust/thermal';

export function columnArea(sx: number, sy: number, sz: number) {
  return (sx * sy * sz) / Math.min(sx, sy, sz);
}

export function cloudOpticalDepth(massDust: number, sx: number, sy: number, sz: number, kpcPerUnit: number) {
  return KAPPA_D * massDust / (2 * Math.PI * columnArea(sx, sy, sz) * det.whole((1000 * kpcPerUnit), 2));
}

// source: 16-point Gauss-Legendre quadrature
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
    escape += weight * ((1 - zeta) / 2 * (1 + det.exp(-depth)) - zeta * det.expm1(-depth) / depth);
  }
  return escape / 2;
}

type DiscTables = AnalyticDiscGas['tables'];

export function ringDust(t: DiscTables, a: DiscTables['rings'][number]) {
  const v = verticalAt(t.vertical, a.r), ep = t.mH2 > 0 ? t.ep * t.dustMass * a.lift * a.mH2 / t.mH2 : 0, coldHI = a.mHI * a.coldMean;
  const dust = (1 - t.ep) * a.dg * (coldHI + a.mH2) + ep;
  const moment = (1 - t.ep) * a.dg * (coldHI * v.HI.mean + a.mH2 * v.H2.mean) + ep * 1000 * t.epHeight;
  return { dust, moment, tau: KAPPA_D * dust / (Math.PI * 1e6 * (det.whole(a.hi, 2) - det.whole(a.lo, 2))), zeta: dust ? Math.min(1, moment / (dust * t.vertical.hStarPc)) : 0 };
}

export function absorbedLuminosity(annuli: Float64Array, field: AnalyticDiscGas) {
  const t = field.tables;
  let absorbed = 0, emittedIr = 0, radial = 0, vertical = 0;
  const thermal = [];
  for (const [i, a] of t.rings.entries()) {
    const { dust, moment, tau, zeta } = ringDust(t, a);
    const visualAreaPc2 = KAPPA_D * dust;
    const heat1e6Lsun = annuli[i]! * (1 - sandwich(tau, zeta));
    const temperatureK = equilibriumDustKelvin(heat1e6Lsun, visualAreaPc2);
    const ir1e6Lsun = dustIrLuminosity(temperatureK, visualAreaPc2);
    thermal.push({ radiusKpc: a.r, dustMassMsun: dust, temperatureK, ir1e6Lsun });
    absorbed += heat1e6Lsun;
    emittedIr += ir1e6Lsun;
    radial += dust * a.r;
    vertical += moment;
  }
  const norm = t.dustMass * t.kpcPerUnit || 1;
  return { absorbed, emittedIr, thermal, hR: radial / (2 * norm), hZ: vertical / (1000 * norm) };
}
