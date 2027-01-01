import { gasSoundMS, pressurePerDensityM2S2 } from '../../core/physics/matter/gas-scale';
import * as det from '../../core/math/det';
import { totalMass, type Inventory } from '../elements';
import type { BirthDisc } from '../systems/orbits/birth-disc';
import { clamp } from '../systems/chance';
import { condensation, condensates, freezeK, type Condensate } from '../systems/orbits/condensation';
import { AU, SUN_KG } from '../systems/record';
import { solarLuminosityW, stefanWm2K4 } from '../../core/physics/constants';
import { gravityM3KgS2 as G } from '../../core/physics/orbits/period';
import type { GrainProfileAtRadius } from './types';

// source: Birnstiel, Klahr & Ercolano 2012, A&A 539, A148, turbulent viscosity and monomer radius
export const ALPHA_TURB = 1e-3;
const MONOMER_MM = 1e-4;
const MAX_PEBBLE_MM = 50;
// source: Birnstiel et al. 2012, silicate fragmentation threshold ~1 m/s, sticky water-ice ~10 m/s
const DRY_FRAG_MS = 1.0;
const ICY_FRAG_MS = 10.0;
const DRY_GRAIN_RHO = 2800;
const ICY_GRAIN_RHO = 1400;

export function iceLinesAt(waterLineAu: number): Readonly<Record<Condensate, number>> {
  const out = {} as Record<Condensate, number>;
  // source: systems/fronts.ts, temperature falls as the inverse square root of the distance.
  for (const phase of condensates) out[phase] = waterLineAu * det.whole(freezeK.water / freezeK[phase], 2);
  return out;
}

export function midplaneTemperatureK(waterLineAu: number, radiusAu: number, fuvFluxG0 = 1): number {
  // source: systems/birth-disc.ts, water freezes at the water line; external FUV floor about 10 K * G0^0.12 (model prior).
  const stellarK = freezeK.water * Math.sqrt(waterLineAu / Math.max(radiusAu, 1e-3));
  return Math.max(stellarK, 10 * det.pow(Math.max(fuvFluxG0, 1), 0.12));
}

export interface GrainContext {
  readonly hostKg: number;
  readonly waterLineAu: number;
  readonly gasMassKg: number;
  readonly dustMassKg: number;
  readonly scaleAu: number;
  readonly innerEdgeAu: number;
  readonly outerCutAu: number | null;
  readonly elements: Inventory;
  readonly fuvFluxG0?: number;
  readonly gapDepthAtRadius?: (radiusAu: number) => { readonly gasFactor: number; readonly dustFactor: number; readonly trapBoost: number };
}

export function speciesSharesAtTemperature(elements: Inventory, temperatureK: number): {
  readonly shares: Readonly<Record<Condensate, number>>;
  readonly dominant: Condensate;
  readonly condensedMassShare: number;
  readonly icy: boolean;
} {
  const buckets = condensation(elements);
  const masses = {} as Record<Condensate, number>;
  let sum = 0;
  for (const phase of condensates) {
    const present = temperatureK <= freezeK[phase] ? totalMass(buckets[phase]) : 0;
    masses[phase] = present;
    sum += present;
  }
  const shares = {} as Record<Condensate, number>;
  let best: Condensate = 'rock';
  let bestShare = -1;
  for (const phase of condensates) {
    const s = sum > 0 ? masses[phase] / sum : phase === 'rock' ? 1 : 0;
    shares[phase] = s;
    if (s > bestShare) {
      bestShare = s;
      best = phase;
    }
  }
  const allElemMass = Math.max(totalMass(elements), 1e-30);
  return {
    shares,
    dominant: best,
    condensedMassShare: sum / allElemMass,
    icy: temperatureK <= freezeK.water && masses.water > 0,
  };
}

// source: isothermal sound speed c_s = sqrt(R T / mu), mean molecular weight mu = 2.34 g/mol for H2+He, over the speed of the orbit
export function heightAt(hostKg: number, temperatureK: number, radiusM: number): { readonly soundMs: number; readonly omega: number; readonly aspect: number } {
  const soundMs = gasSoundMS(1, pressurePerDensityM2S2(temperatureK, 0.00234)), omega = Math.sqrt(G * hostKg / det.whole(radiusM, 3));
  return { soundMs, omega, aspect: soundMs / (omega * radiusM) };
}

// source: Mathis, Rumpl & Nordsieck 1977, dn/da as a^-3.5, so the mass below a grows as its root
/** The share of the dust whose grains are between two sizes, where the largest is `mostMm`. */
export const massBetween = (fromMm: number, toMm: number, mostMm: number): number => {
  const root = (mm: number) => Math.sqrt(clamp(mm, MONOMER_MM, mostMm));
  return (root(toMm) - root(fromMm)) / Math.max(Math.sqrt(mostMm) - Math.sqrt(MONOMER_MM), 1e-12);
};

// source: Birnstiel, Klahr & Ercolano 2012, A&A 539, A148, the Stokes number of a grain in the middle of a disc
const stokesOf = (grainRho: number, grainMm: number, gasKgM2: number) => Math.PI * grainRho * grainMm * 1e-3 / (2 * Math.max(gasKgM2, 1e-4));

// source: photoreal/tools/objects/planet-discs-3/light.py, the skin of a disc one au from a star of one sun, and its middle, K
export const MIDDLE_K = 88, SKIN_K = 285;
export const middleK = (light: number, au: number): number => MIDDLE_K * det.pow(light, .25) * det.pow(au, -.41);

/** The hot inner rim of a disc: how far out it stands, and the share of its star's light that it takes and sends on. */
export interface Rim { readonly au: number; readonly share: number }
// source: arXiv:1006.3485 (Dullemond & Monnier 2010, section 3.1, equations 1 to 6), grains are gone where a wall that faces the star would be hotter than 1500 K, and it shines as a black body of that heat. Its face ends where starlight comes through eight scale heights of its dust, of which a gram takes 10^4 cm2 and a hundredth of the gas is made: some 4.5 to 5.5 heights up, by how much gas there is
export const RIM_K = 1500;
const RIM_M2_PER_KG = 10, RIM_DEEP = 8;
const rimM = (light: number) => Math.sqrt(light * solarLuminosityW / (4 * Math.PI * stefanWm2K4 * det.whole(RIM_K, 4)));
export const rimAu = (light: number): number => rimM(light) / AU;
/** `gasKg`, `bendAu`: the gas of the whole disc, and where its column, r^-1 exp(-r / bendAu), bends down. */
export function rimOf({ light, hostKg, gasKg, bendAu }: { readonly light: number; readonly hostKg: number; readonly gasKg: number; readonly bendAu: number }): Rim {
  const m = rimM(light), gasKgM2 = gasKg / (2 * Math.PI * bendAu * AU * m), deep = RIM_DEEP * gasKgM2 * RIM_M2_PER_KG / Math.sqrt(2 * Math.PI);
  const rise = Math.sqrt(2 * det.log(Math.max(deep, 1))) * heightAt(hostKg, RIM_K, m).aspect;
  return { au: m / AU, share: rise / Math.hypot(1, rise) };
}

// source: OURS, a disc has its form from its planets, its warps and the gas that falls in, and no noise is laid over it: pictures of SPHERE show smooth faces
const SMOOTH = { turb: 0, billow: 0, corr: 0, rag: 0, edgew: 0, halo: 0, inner_rag: 0 } as const;

export interface LaidDisc {
  readonly hostKg: number;
  readonly kelvinAt: (au: number) => number;
  readonly dustKg: number;
  readonly gasKg: number;
  readonly mostGrainMm: number;
  readonly scaleAu: number;
  /** Where its column bends down, as exp(-(r / bendAu)^taper). */
  readonly bendAu: number;
  readonly taper: number;
  /** How strongly its gas is stirred, Shakura & Sunyaev's alpha. */
  readonly alpha: number;
  /** For how long its grains have drifted. */
  readonly years: number;
}
// source: src/kinds/cosmos/birth-disc/optics.ts, the sizes of its two kinds of fine grains, mm; all that is larger lies in a settled sheet
const FINE_MM = 4e-4, MEDIUM_MM = 6e-3;
/** How a disc stands and how its dust is shared out by size, as parameters of a young disc: height at 100 au and its flare, the columns of fine grains (g/cm2), the sheet of large ones (suns) and how hard they settle. */
export function laidByLaw({ hostKg, kelvinAt, dustKg, gasKg, mostGrainMm, scaleAu, bendAu, taper, alpha, years }: LaidDisc): Readonly<Record<'h100' | 'flare' | 'sig_s' | 'sig_m' | 'sand' | 'settle' | 'mostmm' | 'warm' | 'alpha' | 'drift' | keyof typeof SMOOTH, number>> {
  const aspectAt = (au: number) => heightAt(hostKg, kelvinAt(au), au * AU).aspect, far = aspectAt(100), steps = 256, end = det.pow(18.42, 1 / taper);
  let spread = 0;
  for (let i = 0; i < steps; i++) spread += det.exp(-det.pow((i + .5) / steps * end, taper)) * end / steps;
  const areaM2 = Math.max(2 * Math.PI * scaleAu * bendAu * spread * AU * AU, 1), column = (fromMm: number, toMm: number) => dustKg * massBetween(fromMm, toMm, mostGrainMm) / areaM2 / 10;
  return {
    h100: clamp(100 * far, 3.2, 20), flare: clamp(det.log(far / aspectAt(20)) / det.log(5), 0, 0.5),
    sig_s: column(0, FINE_MM), sig_m: column(FINE_MM, MEDIUM_MM), sand: dustKg * massBetween(MEDIUM_MM, mostGrainMm, mostGrainMm) / SUN_KG,
    // source: Dubrulle, Morfill & Sterzik 1995, by St / alpha, here for a grain of one millimetre where the disc is one scale wide
    settle: stokesOf(ICY_GRAIN_RHO, 1, gasKg / areaM2) / alpha, mostmm: mostGrainMm, alpha, warm: SKIN_K / MIDDLE_K,
    // source: Kepler's third law, the angle that the gas at one au has gone round since then
    drift: 2 * Math.PI * Math.sqrt(hostKg / SUN_KG) * years,
    ...SMOOTH,
  };
}

export function grainProfileAt(ctx: GrainContext, radiusAu: number): GrainProfileAtRadius {
  const rAu = Math.max(radiusAu, 0.01);
  const rM = rAu * AU;
  const temperatureK = midplaneTemperatureK(ctx.waterLineAu, rAu, ctx.fuvFluxG0 ?? 1);
  const spec = speciesSharesAtTemperature(ctx.elements, temperatureK);
  const rcM = Math.max(ctx.scaleAu, 1) * AU;
  // source: Lynden-Bell & Pringle 1974 similarity column Sigma(r) = M / (2 pi r_c r) exp(-r / r_c)
  const innerDx = (ctx.innerEdgeAu - rAu) / Math.max(0.15 * ctx.innerEdgeAu, 0.02);
  const innerTaper = rAu < ctx.innerEdgeAu ? det.exp(-(innerDx * innerDx)) : 1;
  const outerDx = ctx.outerCutAu ? (rAu - ctx.outerCutAu) / Math.max(0.12 * ctx.outerCutAu, 0.5) : 0;
  const outerTaper = ctx.outerCutAu && rAu > ctx.outerCutAu ? det.exp(-(outerDx * outerDx)) : 1;
  const gap = ctx.gapDepthAtRadius ? ctx.gapDepthAtRadius(rAu) : { gasFactor: 1, dustFactor: 1, trapBoost: 1 };
  const baseProfile = det.exp(-rAu / Math.max(ctx.scaleAu, 1)) / (2 * Math.PI * rcM * rM);
  const gasSurfaceKgM2 = ctx.gasMassKg * baseProfile * innerTaper * outerTaper * gap.gasFactor;
  // source: Andrews 2020, arXiv:2001.05007 & Lodders 2003: dust column tracks condensed volatile species jump across snow lines
  const coldSpec = speciesSharesAtTemperature(ctx.elements, 15);
  const condenseFactor = coldSpec.condensedMassShare > 0
    ? clamp(spec.condensedMassShare / coldSpec.condensedMassShare, 1e-4, 1)
    : 1;
  const dustScaleAu = Math.max(0.65 * ctx.scaleAu, 1.5);
  const dustBase = det.exp(-rAu / dustScaleAu) / (2 * Math.PI * (dustScaleAu * AU) * rM);
  const dustSurfaceKgM2 = ctx.dustMassKg * dustBase * innerTaper * outerTaper * gap.dustFactor * gap.trapBoost * condenseFactor;

  const { soundMs, omega } = heightAt(Math.max(ctx.hostKg, 0.05 * SUN_KG), temperatureK, rM);
  const gasScaleHeightM = soundMs / omega;
  const gasScaleHeightAu = gasScaleHeightM / AU;
  const keplerMs = omega * rM;
  const grainRho = spec.icy ? ICY_GRAIN_RHO : DRY_GRAIN_RHO;
  const vFrag = spec.icy ? ICY_FRAG_MS : DRY_FRAG_MS;

  // source: Birnstiel et al. 2012 eqs. 8 & 18, fragmentation and radial-drift maximum Stokes numbers
  const stFrag = 0.37 * (vFrag * vFrag) / (3 * ALPHA_TURB * soundMs * soundMs);
  const dustToGasLocal = gasSurfaceKgM2 > 1e-12 ? clamp(dustSurfaceKgM2 / gasSurfaceKgM2, 1e-6, 0.5) : 1e-4;
  const pressureSlope = 2.75 + rAu / Math.max(ctx.scaleAu, 1);
  const stDrift = 0.55 * dustToGasLocal * det.whole(keplerMs / soundMs, 2) / pressureSlope * gap.trapBoost;
  const stMax = Math.max(1e-7, Math.min(stFrag, stDrift));
  const aMaxM = (2 * Math.max(gasSurfaceKgM2, 1e-5) / (Math.PI * grainRho)) * stMax;
  const maxGrainRadiusMm = clamp(aMaxM * 1000, MONOMER_MM, MAX_PEBBLE_MM);

  // source: MRN / Birnstiel power law dn/da ~ a^-3.5 => cumulative mass M(<a) proportional to sqrt(a) - sqrt(a_min)
  const rootMin = Math.sqrt(MONOMER_MM);
  const root1Um = Math.sqrt(Math.min(maxGrainRadiusMm, 1e-3));
  const root100Um = Math.sqrt(Math.min(maxGrainRadiusMm, 0.1));
  const rootMax = Math.sqrt(maxGrainRadiusMm);
  const span = Math.max(rootMax - rootMin, 1e-12);
  const subMicronShare = maxGrainRadiusMm <= MONOMER_MM * 1.01 ? 1 : clamp((root1Um - rootMin) / span, 0, 1);
  const micronShare = maxGrainRadiusMm <= 1e-3 ? 0 : clamp((root100Um - root1Um) / span, 0, 1 - subMicronShare);
  const pebbleShare = Math.max(0, 1 - subMicronShare - micronShare);

  // source: Dubrulle, Morfill & Sterzik 1995 & Tazaki et al. 2024 (arXiv:2412.07523), vertical dust settling H_d = H_g / sqrt(1 + St / alpha)
  const stSmall = stokesOf(grainRho, 1e-3, gasSurfaceKgM2);
  const smallDustScaleHeightAu = Math.max(0.01 * rAu, gasScaleHeightAu / Math.sqrt(1 + stSmall / ALPHA_TURB));
  const pebbleScaleHeightAu = Math.max(0.005 * rAu, gasScaleHeightAu / Math.sqrt(1 + stMax / ALPHA_TURB));

  return {
    radiusAu: rAu,
    temperatureK,
    gasSurfaceKgM2,
    dustSurfaceKgM2,
    maxGrainRadiusMm,
    subMicronShare,
    micronShare,
    pebbleShare,
    gasScaleHeightAu,
    smallDustScaleHeightAu,
    pebbleScaleHeightAu,
    speciesShares: spec.shares,
    dominantSpecies: spec.dominant,
  };
}

export function birthDiscGrainMix(disc: BirthDisc, radiusAu = disc.waterLineAu): {
  readonly names: readonly string[];
  readonly share: Float64Array;
  readonly profile: GrainProfileAtRadius;
} {
  const dustKg = disc.massKg * 0.01;
  const profile = grainProfileAt({
    hostKg: disc.hostKg,
    waterLineAu: disc.waterLineAu,
    gasMassKg: disc.massKg - dustKg,
    dustMassKg: dustKg,
    scaleAu: disc.scaleAu,
    innerEdgeAu: Math.max(0.05, disc.rockLineAu * 0.5),
    outerCutAu: disc.settlingAu,
    elements: disc.elements,
  }, radiusAu);
  const names = [
    ...condensates.map(c => `${c} grains`),
    'sub-micron (<1 um)',
    'micron (1-100 um)',
    'pebbles (>0.1 mm)',
  ];
  const share = new Float64Array(names.length);
  for (let i = 0; i < condensates.length; i++) share[i] = 0.5 * profile.speciesShares[condensates[i]!];
  share[condensates.length] = 0.5 * profile.subMicronShare;
  share[condensates.length + 1] = 0.5 * profile.micronShare;
  share[condensates.length + 2] = 0.5 * profile.pebbleShare;
  return { names, share, profile };
}
