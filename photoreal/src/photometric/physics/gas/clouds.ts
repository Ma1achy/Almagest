import { randF32 } from '../../../rosse-core/rng';
import { STREAM_PHOTO_DUST } from '../../../rosse-core/streams';
import { smoothstep01 } from '../../subsystems/galaxy-field';
import { params as p } from '../data/params';
import { G } from '../units';
import { bins, type AnalyticDiscGas } from './gas-field';
import { verticalAt } from './vertical';

export function cloudSigma(pressure: number, e: number) {
  const alpha = p.virIa + (p.virArm - p.virIa) * e;
  return Math.sqrt(20 * p.phiP * pressure / (3 * Math.PI * alpha * G * 1000));
}

// Work in units of the completeness limit. Near gamma=-2 use expm1
// to retain the logarithmic limit of the mass integral.
export function spectrum(e: number, toomre: number) {
  const gamma = p.gammaIa + e * (p.gammaArm - p.gammaIa);
  const upper = Math.min(p.massHi, toomre) * p.armRatio ** (e - 1);
  const log = Math.log(upper / p.massLo);
  const integral = gamma === -2 ? log : Math.expm1((gamma + 2) * log) / (gamma + 2);
  const norm = upper > p.massLo ? 1 / (p.massLo * integral * (-1 - gamma)) : 0;
  return { gamma, upper, norm, end: (upper / p.massLo) ** (gamma + 1) };
}

export function above(s: ReturnType<typeof spectrum>, mass: number) {
  return mass >= s.upper ? 0 : s.norm * ((mass / p.massLo) ** (s.gamma + 1) - s.end);
}

export const random = (seed: number, i: number, lane: number) => randF32(seed, STREAM_PHOTO_DUST, i, 20 + lane);

// Irrational rotations in mass rank spread the finite catalogue over the
// conditional CDFs. Seeded shifts preserve nested prefixes at every tier.
export const goldenStep = (Math.sqrt(5) - 1) / 2;

export function quantile(cdf: Float64Array, u: number) {
  let lo = 0, hi = cdf.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid]! <= u) lo = mid + 1;
    else hi = mid;
  }
  const start = lo ? cdf[lo - 1]! : 0;
  return { index: lo, fraction: (u - start) / (cdf[lo]! - start || 1) };
}

export function cloudCatalogue(field: AnalyticDiscGas, count: number, seed: number) {
  const t = field.tables, g = t.profiles;
  const cells = t.rings.flatMap(a => {
    const kappa = field.model.sample('kappa', a.r) / 1000;
    const inner = 1 - smoothstep01(p.inner, p.outer, a.r / g.r25);
    const ring = field.frame.rings?.x2 ?? p.x2Fraction * field.frame.params.barLen;
    const x2 = a.r / field.kpcPerUnit / ring;
    return Array.from(a.W, (w, j) => {
      const e = field.frame.wBar && x2 >= p.x2Ratio && x2 <= 1 ? 1 :
        Math.max(inner, a.peak > 1 ? smoothstep01(1, a.peak, w) : 0);
      const sigma = g.sigmaHI(a.r) * a.HI[j]! + g.sigmaH2(a.r) * a.H2[j]!;
      const toomre = 4 * Math.PI ** 5 * (G * 1000) ** 2 * sigma ** 3 / kappa ** 4;
      const s = spectrum(e, toomre);
      return { ...s, e, mass: a.mH2 * a.H2[j]! / bins };
    });
  });
  // Tabulate N(>M) by ring. Interpolate in log mass, then evaluate
  // the conditional azimuthal CDF directly at the selected mass.
  const steps = 128, logStep = Math.log(p.massHi / p.massLo) / steps;
  const curves = Array.from({ length: steps + 1 }, () => new Float64Array(bins));
  for (let k = 0; k < cells.length; k++) {
    const c = cells[k]!;
    if (!c.norm) continue;
    const decay = Math.exp(logStep * (c.gamma + 1));
    for (let i = 0, x = 1; i < steps && x > c.end; ++i, x *= decay)
      curves[i]![k >> 6]! += c.mass * c.norm * (x - c.end);
  }
  for (const row of curves) for (let j = 1; j < bins; ++j) row[j]! += row[j - 1]!;
  const radial = new Float64Array(bins), azimuth = new Float64Array(bins);
  const clouds = [];
  const radialShift = random(seed, 0, 0);
  let k = steps;
  for (let i = 0; i < count && i + .5 <= curves[0]![bins - 1]!; i++) {
    const target = i + .5;
    while (k > 1 && curves[k - 1]![bins - 1]! < target) --k;
    const a = curves[k - 1]!, b = curves[k]!;
    const f = (a[bins - 1]! - target) / (a[bins - 1]! - b[bins - 1]!);
    const mass = p.massLo * Math.exp(logStep * (k - 1 + f));
    for (let j = 0; j < bins; j++) radial[j] = a[j]! + f * (b[j]! - a[j]!);
    const { index, fraction } = quantile(radial, ((radialShift + i * (Math.SQRT2 - 1)) % 1) * target);
    const ring = t.rings[index]!;
    const low = p.massLo * Math.exp(logStep * (k - 1)), high = p.massLo * Math.exp(logStep * k);
    let total = 0;
    for (let j = 0; j < bins; j++) {
      const cell = cells[index * bins + j]!;
      total += cell.mass * ((1 - f) * above(cell, low) +
        f * above(cell, high));
      azimuth[j] = total;
    }
    const angle = quantile(azimuth, ((random(seed, index, 1) + i * goldenStep) % 1) * total);
    const phi = 2 * Math.PI * (angle.index + angle.fraction) / bins;
    const cell = cells[index * bins + angle.index]!;
    const r = Math.sqrt(ring.lo ** 2 + fraction * (ring.hi ** 2 - ring.lo ** 2));
    const sigma = cloudSigma(verticalAt(t.vertical, r).pMid, cell.e);
    const radius = Math.sqrt(mass / (Math.PI * sigma));
    const sigmaV = p.linewidth * Math.sqrt(sigma * radius / p.srby);
    clouds.push({ mass, radius, sigma, sigmaV, r, phi, index, e: cell.e, upper: cell.upper });
  }
  return clouds;
}
