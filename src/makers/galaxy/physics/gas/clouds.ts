import { isAccepted } from '../../generator';
import * as accepted from '../../generator/gas/clouds';
import { randF32 } from '../../../../core/random/rng';
import { STREAM_PHOTO_DUST } from '../../../../core/stream/names';
import { smoothstep01 } from '../../subsystems/galaxy-field';
import { params as p } from '../data/params';
import { G } from '../../../../core/math/dynamics-units';
import { complexesAt, discStructure, LOG_SIGMA, patchGain, structureAt } from './flow/disc-structure';
import { azimuth, bins, shockSite, modulation, radialPair, ringIndex, type AnalyticDiscGas } from './field';
import { verticalAt } from './flow/vertical';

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

// Persistent ranks. Draw positions from molecular mass, independently of
// the numerical grid and of how many lower-mass objects fit in this tier.
// The OB draw and GMC catalogue share a finite prefix. Reuse its
// coordinates for this immutable gas pattern only. A new edit gets a
// new field. Changes to the vertical solver do not affect planar ranks.
/** Places weighed for one cloud. */
const PLACES = 8;
/** H2 of the gas maps' own patches and complexes (disc-structure.ts) at a place, over what the 64 steps of a ring's table hold of them. */
export function gathered(field: AnalyticDiscGas, r: number, phi: number): number {
  const s = discStructure(field.frame);
  const at = (cell: number) => { const { log, gate } = structureAt(s, r, phi, cell, false); return patchGain(LOG_SIGMA.H2, log, gate) * complexesAt(s, r, phi, cell, gate); };
  return at(.05) / at(2 * Math.PI * r / bins);
}
type Site = { r: number; phi: number; e: number; ridge: number; bend: number };
const siteCache = new WeakMap<AnalyticDiscGas, Site[]>();
export function molecularSite(field: AnalyticDiscGas, id: number, seed: number) {
  if (isAccepted(field.frame.params)) return accepted.molecularSite(field, id, seed);
  let cache: Site[] | undefined;
  if (seed === (field.frame.params.seed >>> 0) && id >= 0 && id < 4096) {
    cache = siteCache.get(field);
    if (!cache) siteCache.set(field, cache = []);
    if (cache[id]) return cache[id];
  }
  const t = field.tables;
  // Sum of exponential variates has PDF x exp(-x), so (1 + x) exp(-x) of the
  // gas lies outside x: carry that rank to the galaxy's own profile.
  const x = -Math.log(Math.max(1e-10, random(seed, id, 7) * random(seed, id, 8)));
  const r = t.profiles.molecularRadius((1 + x) * Math.exp(-x), t.profiles.lH2 * x);
  const row = radialPair(t, r), captured = random(seed, id, 9) < .32;
  const place = (rank: number) => shockSite(field, r, azimuth(row, false, rank % 1), captured, 0, id % 2);
  // The CDF knows the ring in 64 steps. The gas maps' finer patches and complexes decide between a few places of the same law.
  const first = random(seed, 0, 1) + id * goldenStep;
  let chosen = place(first);
  if (id < 4096) {
    let sum = gathered(field, r, chosen.phi);
    for (let k = 1; k < PLACES; k++) {
      const other = place(first + random(seed, id, 30 + 2 * k)), w = gathered(field, r, other.phi);
      sum += w;
      if (random(seed, id, 31 + 2 * k) * sum < w) chosen = other;
    }
  }
  const { phi, ridge, bend } = chosen;
  const inner = 1 - smoothstep01(p.inner, p.outer, r / t.profiles.r25);
  const e = Math.max(inner, smoothstep01(.9, 2, modulation(row, 'H2', phi)));
  const site = { r, phi, e, ridge, bend };
  if (cache) cache[id] = site;
  return site;
}

// Model a smaller bound fraction in low-pressure gas away from a
// compression front. The transition in Msun/pc² and the half-mass floor
// are soft priors. The rest contributes to the diffuse H2 column.
export function boundFraction(sigma: number, ridge: number) {
  return 1 - .5 * (1 - ridge) * (1 - smoothstep01(20, 65, sigma));
}

export function cloudCatalogue(field: AnalyticDiscGas, count: number, seed: number) {
  if (isAccepted(field.frame.params)) return accepted.cloudCatalogue(field, count, seed);
  const t = field.tables;
  const arm = spectrum(1, Infinity), interarm = spectrum(0, Infinity);
  const clouds = [];
  for (let i = 0; i < count; i++) {
    const { r, phi, e, ridge, bend } = molecularSite(field, i, seed);
    // Invert N(>M) per unit molecular mass at the shared OB rank.
    // Sites already sample H2, so the same fraction of ranks and of
    // mass belongs to each environment. Unresolved mass stays diffuse.
    const confinement = smoothstep01(.35, .95, ridge);
    const mf = confinement === 0 ? interarm : confinement === 1 ? arm : spectrum(confinement, Infinity);
    const sigma = cloudSigma(verticalAt(t.vertical, r).pMid, e);
    const reservoir = t.mH2 * boundFraction(sigma, ridge);
    const mass = p.massLo * (mf.end + (i + .5) / (mf.norm * reservoir)) ** (1 / (mf.gamma + 1));
    const radius = Math.sqrt(mass / (Math.PI * sigma));
    // PHANGS-ALMA (Rosolowsky+21): roughly a factor two scatter
    // about median virial parameters 1.2 (arm) and 1.4 (interarm).
    const z = Math.sqrt(-2 * Math.log(Math.max(1e-9, random(seed, i, 5)))) *
      Math.cos(2 * Math.PI * random(seed, i, 6));
    const alpha = (p.virIa + e * (p.virArm - p.virIa)) * 2 ** z;
    const sigmaV = Math.sqrt(alpha * G * 1000 * mass / (5 * radius));
    clouds.push({ mass, radius, sigma, sigmaV, r, phi, ridge, bend, index: ringIndex(t, r), e, upper: mf.upper });
  }
  return clouds;
}
