import { params as p } from '../data/params';
import type { GalaxyPotential } from '../potential';
import { G, KPC_METRES } from '../../../../core/math/dynamics-units';
import type { GasProfiles } from './profiles';

// P/k in K cm^-3 from Msun pc^-3 (km/s)^2. The SI velocity and
// volume factors cancel. IAU nominal solar mass and exact SI k_B.
const conversion = 1.98847e30 / (KPC_METRES / 1000) ** 3 / 1.380649e-23;

export function leroyPressure(gas: number, stars: number, rd: number) {
  // Keep the dispersion and stellar flattening used to calibrate the
  // pressure law independent of the dynamical thickness calculation.
  const g = G * 1000;
  const term = p.sigmaEstimator * Math.sqrt(stars * p.flattenStars / (2 * Math.PI * g * rd * 1000));
  return conversion * Math.PI / 2 * g * gas * (gas + term);
}

export const rmolFromPressure = (pressure: number) => (pressure / 10 ** p.logP0) ** p.pressureIndex;

export function line(points: number[][]) {
  let x = 0, y = 0, xy = 0, xx = 0;
  for (const row of points) {
    const a = row[0]!, b = row[1]!;
    x += a;
    y += b;
    xy += a * b;
    xx += a * a;
  }
  const n = points.length;
  const slope = (xy - x * y / n) / (xx - x * x / n);
  return { slope, intercept: (y - x * slope) / n };
}

export function fitRmol(m: GalaxyPotential, g: GasProfiles) {
  const points = Array.from({ length: 81 }, (_, i) => {
    const r = (.2 + i / 100) * g.r25;
    const hi = g.sigmaHI(r), h2 = g.sigmaH2(r);
    return [Math.log10(leroyPressure(hi + h2, m.stars.surfaceDensity(r) / 1e6, m.rd)), Math.log10(h2 / hi)];
  });
  const { slope, intercept } = line(points);
  return { alpha: slope, logP0: -intercept / slope, points };
}
