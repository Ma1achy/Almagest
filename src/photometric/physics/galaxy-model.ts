import { isAccepted } from '../generator';
import { MOLECULAR_KMS } from '../generator/accepted/params';
import { acceptedBudget, acceptedLightPerMass, COMPACT, recentShare } from '../generator/accepted/budget';
import { starHistory, type StarHistory } from './star-history';
import { gasMasses } from './gas/masses';
import { discAge, MASS_NORMALIZATION, solarML, stellarML } from './mass-to-light';
export { discAge, MASS_NORMALIZATION, stellarML };
import type { ProceduralGalaxyParams } from '../types';
import { GalaxyPotential, type GalaxyInput } from './potential';
import { abundanceMatch, spiralHaloMass } from './halo';
import { SCENE_RD } from './units';
import { starAges } from './star-ages';

/** Gyr since the Milky Way's bar formed, 8 +- 1 (Sanders+2024 arXiv:2311.00035); taken for bars with no measured age. */
export const BAR_AGE = 8;

// g2=0 retains the legacy comparison path.
// The HUD uses physical unit metadata in either mode.
// D1 catalogue remains independently reproducible in the G0 regression suite.
export const USE_D1_DUST = false;
// Fixed for the renderer lifetime, including device recovery.
const query = new URLSearchParams(globalThis.location?.search);
export const USE_GAS_FIELD = query.get('g2') !== '0';
export const USE_GALAXY_POTENTIAL = query.get('g1b') === '1';

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** r light (L_sun) per M_sun formed at an age in Myr, solar metallicity. The
 * table's young stars are per mass formed on the Kroupa scale of measured
 * rates: its 0.1-0.2 um light over 100 Myr is Kennicutt & Evans (2012)'s. Under
 * 12 Myr it is 12-24 % below FSPS (MIST, Kroupa); see DESIGN.md section 16. */
export const lightPerFormed = (ageMyr: number) => MASS_NORMALIZATION / stellarML(6 + Math.log10(Math.max(1, ageMyr)), 0);

/** A stellar mass's metals over the Milky Way's (5e10 Msun). */
const metalsOfMass = (stellarMass: number) => .24 * (Math.tanh(Math.log10(Math.max(1, stellarMass)) - 10.4) - Math.tanh(Math.log10(5e10) - 10.4));
/** log Z (solar 0) of a thin disc's stars, `lengths` scale lengths out. The Milky
 * Way's are solar on average at the Sun, 8.2 kpc out, and fall by .06 dex a kpc
 * (Bland-Hawthorn & Gerhard 2016 sec. 5.3), .156 in a scale length of 2.6 kpc.
 * The same fall per scale length in other discs is assumed. */
export const discMetals = (stellarMass: number, lengths: number) =>
  Math.min(.25, Math.max(-1.45, metalsOfMass(stellarMass) - .156 * (lengths - 8.2 / 2.6)));
/** log Z of a thick disc's stars: [Fe/H] of -.6 with alpha elements up by .3, so -.35 in all metals, and no fall with radius. */
export const thickMetals = (stellarMass: number) => metalsOfMass(stellarMass) - .35;

/** Oldest star, Myr, followed as a group of its birth place (stellar-ages.ts); associations are gone by `ASSOCIATION_LIFE`. */
export const YOUNG_LIFE = 100, ASSOCIATION_LIFE = 72;
/** Age that parts knots from skirt, Myr: the two spectra of the young stars (stellar-spectra.wgsl). */
export const KNOT_LIFE = 10;
/** Where the stars of one age are drawn, shares that add to 1: in their H II
 * region, in their association, and dispersed in the thin disc. Clusters leave
 * their gas by about 5 Myr (Corbelli+2017, M33). A fifth of a younger complex
 * lying outside its gas, and half of an association gone at 36 Myr, are assumed. */
export function youngPlace(ageMyr: number) {
  const cluster = smooth(0, 2, ageMyr) * (.2 + .8 * smooth(3, 6, ageMyr)), bound = 1 - smooth(0, ASSOCIATION_LIFE, ageMyr);
  return { region: 1 - cluster, association: cluster * bound, dispersed: cluster * (1 - bound) };
}
/** Light and mass of the three parts per M_sun/yr, over the ages above, on either side of KNOT_LIFE. */
const YOUNG = (['region', 'association', 'dispersed'] as const).map(part => {
  const light = [0, 0], mass = [0, 0];
  const n = 2000, dt = YOUNG_LIFE / n;
  for (let i = 0; i < n; i++) {
    const t = (i + .5) * dt, share = youngPlace(t)[part] * dt * 1e6, c = t < KNOT_LIFE ? 0 : 1;
    light[c]! += share * lightPerFormed(t);
    mass[c]! += share * MASS_NORMALIZATION;
  }
  return { light, mass };
});
/** Light per present M_sun/yr and mass-to-light ratio of the region, association and dispersed parts, for births that ran at `births` times the present rate. */
export const youngParts = (births: readonly number[] = [1, 1]) => YOUNG.map(y => {
  const light = y.light[0]! * births[0]! + y.light[1]! * births[1]!;
  return { light, ml: (y.mass[0]! * births[0]! + y.mass[1]! * births[1]!) / light };
});
/** Light and mass-to-light ratio per M_sun/yr of births held from `YOUNG_LIFE` to 1 Gyr. */
export const MIDDLE = (() => {
  let light = 0;
  for (let i = 0; i < 900; i++) light += 1e6 * lightPerFormed(YOUNG_LIFE + i + .5);
  return { light, ml: 900e6 * MASS_NORMALIZATION / light };
})();

const old = solarML(10), disc = stellarML(9.76, 0), young = solarML(8.1);

/** Gas phases of a scene of this stellar mass, with its measured shares and rate. Null without a gas model. */
function gasPhases(p: ProceduralGalaxyParams, stellarMass: number, bulgeFraction: number) {
  if (p.gasFraction === 0) return null;
  const phases = gasMasses(stellarMass, bulgeFraction, p.knots, p.seed >>> 0, p.quenchRadius);
  if (p.gasFraction != null) {
    const f = Math.max(0, Math.min(.95, p.gasFraction));
    const scale = stellarMass * f / ((1 - f) * (phases.mHI + phases.mH2));
    phases.mHI *= scale;
    phases.mHIH *= scale;
    phases.mH2 *= scale;
  }
  // A measured molecular share of the gas, and a measured star-formation
  // rate that sets the depletion time t_dep = mH2 / SFR.
  if (p.molecularFraction != null) {
    const total = phases.mHI + phases.mH2, f = Math.max(0, Math.min(1, p.molecularFraction));
    const hi = total * (1 - f) / phases.mHI;
    phases.mHI *= hi;
    phases.mHIH *= hi;
    phases.mH2 = total * f;
    phases.measured = true;
  }
  if (p.starFormationRate) phases.depletion = phases.mH2 / p.starFormationRate;
  if (p.gasOH) phases.metallicity = { centre: p.gasOH[0], slopePerKpc: p.gasOH[1] };
  return phases;
}

/**
 * r light (L_sun) of a scene of this stellar mass, part by part. The stars
 * under 1 Gyr shine by the rate its gas forms them at (stellarLight draws the
 * same light); the rest of the mass is an old bulge and a disc of 6 Gyr.
 */
export function lightOfMass(p: ProceduralGalaxyParams, stellarMass: number) {
  const bulgeFraction = Math.max(0, Math.min(1, p.bulge));
  const activity = Math.max(0, Math.min(1, p.knots * (p.gasFraction == null ? 1 : .6 + p.gasFraction)));
  const spheroid = Math.max(0, Math.min(1, (bulgeFraction - .6) / .26));
  const oldML = disc + (old - disc) * spheroid * spheroid * (3 - 2 * spheroid);
  const discMass = (1 - bulgeFraction) * stellarMass, bulgeLight = bulgeFraction * stellarMass / old;
  const gas = USE_GAS_FIELD ? gasPhases(p, stellarMass, bulgeFraction) : null;
  let recentLight: number, recentMass: number;
  if (gas) {
    const rate = gas.mH2 / gas.depletion, { births } = starHistory(stellarMass, rate, bulgeFraction);
    const middle = births[2]! * MIDDLE.light, parts = youngParts(births);
    recentLight = rate * (middle + parts.reduce((t, y) => t + y.light, 0));
    recentMass = rate * (middle * MIDDLE.ml + parts.reduce((t, y) => t + y.light * y.ml, 0));
  } else {
    // Hold the recent-to-field light ratio fixed when ageing the underlying
    // disc. Convert the reference mass odds through the two SSP M/Ls.
    const reference = .025 * activity;
    recentMass = discMass * reference / (reference + (1 - reference) * disc / solarML(9.5));
    recentLight = recentMass / young;
  }
  const discLight = Math.max(0, discMass - recentMass) / oldML + recentLight;
  return { light: bulgeLight + discLight, bulgeLight, discLight, recentLight, discMass, bulgeFraction, activity };
}

/**
 * r light (L_sun) of a galaxy of the accepted look: its old light, by mass as its pictures had it, and on top what the stars its gas forms
 * now (under 100 Myr, drawn as in every galaxy) shine more than the few clusters and regions those pictures drew. Taken out of the smooth
 * disc instead, it left the sky of the Sun a sixth darker than they were.
 */
function acceptedLight(p: ProceduralGalaxyParams, stellarMass: number): { light: number; before: number } {
  const before = stellarMass * acceptedLightPerMass(p), b = Math.max(0, Math.min(1, p.bulge)), gas = USE_GAS_FIELD ? gasPhases(p, stellarMass, b) : null;
  if (!gas) return { light: before, before };
  const rate = gas.mH2 / gas.depletion, now = rate * youngParts(starHistory(stellarMass, rate, b).births).reduce((t, y) => t + y.light, 0);
  return { light: before + Math.max(0, now - (COMPACT.ob + COMPACT.hii) * recentShare({ ...p, intrinsicLum1e6LsunR: before / 1e6 }) * before), before };
}
/** Its budget: mass from light, and the shares of light, of which the young light added has none of the bulge's. */
function budgetOfAccepted(p: ProceduralGalaxyParams) {
  const target = p.intrinsicLum1e6LsunR * 1e6;
  let mass = target / acceptedLightPerMass(p), at = acceptedLight(p, mass);
  for (let i = 0; i < 60 && target > 1 && Math.abs(at.light / target - 1) > 1e-10; i++) at = acceptedLight(p, mass *= target / at.light);
  if (!(target > 1)) return { ...acceptedBudget(p), before: 1 };
  const was = acceptedBudget({ ...p, intrinsicLum1e6LsunR: at.before / 1e6 }), before = at.before / at.light, bulgeLight = was.bulgeLight * before;
  return { ...was, bulgeLight, recentLight: was.recentLight * before + 1 - before, discML: was.discML * (1 - was.bulgeLight) * before / (1 - bulgeLight), before };
}

/** r light (L_sun) that a galaxy of this stellar mass has under its generator. */
export function lightFor(p: ProceduralGalaxyParams, stellarMass: number): number {
  return isAccepted(p) && !p.ages ? acceptedLight(p, stellarMass).light : lightOfMass(p, stellarMass).light;
}

const budgets = new Map<string, ReturnType<typeof solveBudget> & { /** Share of the accepted look's light that its pictures had. */ before?: number }>();
/** Stellar mass and light shares of a scene from its r light: the inverse of `lightOfMass`. */
export function stellarBudget(p: ProceduralGalaxyParams) {
  // A galaxy that brings the ages of its light (the census's record) has its mass from them.
  const accepted = isAccepted(p) && !p.ages, key = [accepted, p.clumpVdi, p.collisionalRing, p.ramPressure, p.mergerSep, p.scaffoldOnly, p.gasOH, p.intrinsicLum1e6LsunR, p.bulge, p.knots, p.gasFraction, p.molecularFraction, p.starFormationRate, p.quenchRadius, p.seed, ...(p.ages ?? [])].join();
  let found = budgets.get(key);
  if (!found) {
    if (budgets.size > 64) budgets.clear();
    budgets.set(key, found = accepted ? budgetOfAccepted(p) : solveBudget(p));
  }
  return found;
}
function solveBudget(p: ProceduralGalaxyParams) {
  // A galaxy with a known history (the census's record) brings its mass and the ages of its light with it.
  const known = p.intrinsicLum1e6LsunR > 0 && starAges(p);
  if (known) {
    const bulgeFraction = Math.max(0, Math.min(1, p.bulge)), light = p.intrinsicLum1e6LsunR * 1e6, stellarMass = known.massPerLight * light;
    const bulgeLight = Math.min(.999, known.spheroid.share), recentLight = Math.min(1 - bulgeLight, known.layers.slice(0, 3).reduce((t, l) => t + l.share, 0));
    return { stellarMass, bulgeFraction, bulgeLight, recentLight, activity: lightOfMass(p, stellarMass).activity, discML: (1 - bulgeFraction) * stellarMass / ((1 - bulgeLight) * light) };
  }
  // Dark calibration scenes still need a finite coordinate frame.
  const target = p.intrinsicLum1e6LsunR * 1e6;
  let stellarMass = Math.max(1, 1.5 * target), at = lightOfMass(p, stellarMass);
  // Light grows a little slower than mass, so scaling by the miss closes in on it.
  for (let i = 0; i < 60 && target > 1 && Math.abs(at.light / target - 1) > 1e-10; i++) {
    stellarMass = Math.max(.1 * target, stellarMass * target / at.light);
    at = lightOfMass(p, stellarMass);
  }
  const { light, discMass, bulgeFraction, activity } = at;
  return { stellarMass, bulgeFraction, bulgeLight: at.bulgeLight / light, recentLight: at.recentLight / light, activity, discML: discMass / at.discLight };
}

/** The scene's births over the last Gyr and its older stars' places, from its mass, bulge and present rate (star-history.ts). */
export function historyOf(p: ProceduralGalaxyParams): StarHistory {
  const { stellarMass, bulgeFraction } = stellarBudget(p), gas = galaxyInput(p).phases;
  return starHistory(stellarMass, gas ? gas.mH2 / gas.depletion : 0, bulgeFraction);
}

/** Bar strength 0 to 1, as the scene's wBar. */
const barWeight = (bar: number) => { const x = Math.min(1, Math.max(0, bar / .65)); return x * x * (3 - 2 * x); };
/** Total M200 and concentration before contraction: 1.0e12 suns lies in the measured range 0.5 to 1.6e12
 * (review 2608.10189); c = 9.4 from Cautun et al. 2020, 1911.04557. */
export const MILKY_WAY_HALO = { m200: 1e12, c200: 9.4 } as const;

export function galaxyInput(p: ProceduralGalaxyParams, physical = USE_GAS_FIELD): GalaxyInput {
  const { stellarMass, bulgeFraction, activity } = stellarBudget(p);
  const seed = p.seed >>> 0;
  // Smooth the narrow crossover so a B/T scrub does not jump between
  // halo masses. Both priors use the same scatter lane for this galaxy.
  const x = Math.min(1, Math.max(0, (bulgeFraction - 0.5) / 0.1));
  const mix = x * x * (3 - 2 * x);
  const m200 = x > 0 && x < 1
    ? spiralHaloMass(stellarMass, seed) ** (1 - mix) * abundanceMatch(stellarMass, seed) ** mix
    : undefined;
  const phases = physical ? gasPhases(p, stellarMass, bulgeFraction) : null;
  return {
    ...(physical ? { physical, phases: phases ?? undefined, anchor: p.kpcPerUnit } : {}),
    stellarMass, bulgeFraction, seed, m200, molecularRing: (p.molecularRing ?? 0) > 0,
    ...(p.haloModel && !isAccepted(p) ? { haloModel: p.haloModel } : {}),
    // The corrected halo of the Milky Way takes the measured mass, not a draw from its stars.
    ...(!isAccepted(p) && p.haloModel === 'contracted' && (p.molecularRing ?? 0) > 0 ? MILKY_WAY_HALO : {}),
    haloPrior: bulgeFraction > 0.5 ? 'moster' : 'spiral',
    gasMass: phases ? phases.mHI + phases.mH2 : stellarMass * (p.gasFraction == null
      ? (1 - bulgeFraction) * .25 * activity : p.gasFraction / Math.max(.05, 1 - p.gasFraction)),
    barLengthRd: Math.max(0.25, p.barLen) / SCENE_RD,
    ...isAccepted(p) ? { molecularKms: MOLECULAR_KMS } : { barSweep: { strength: barWeight(p.bar), ageGyr: p.barAgeGyr ?? BAR_AGE } },
    // Q_T(a) = 2 amplitude / Vc². Dilution by a hot central component.
    // At log M* = 10.65–10.8, the audit peak-force estimator gives
    // median Qb ≈ .16 (S⁴G). This is a quadrupole proxy for the bar.
    barStrength: .12 * p.bar * (1 - bulgeFraction),
    barCrRatio: 1.08 + .23 * (1 - p.bar) + .18 * (p.gasFraction ?? .2),
    arms: Math.max(1, p.arms),
    armStrength: 0.05 * p.armStrength * Math.min(1, Math.max(0, p.arms)),
    pitchOffsetDeg: p.pitchOffsetDeg ?? 0,
  };
}

/** Share of gas in the mass of stars and gas, and what is born, Suns a year. */
export function gasAndBirths(p: ProceduralGalaxyParams): { gas: number; births: number } {
  const g = galaxyInput(p, true); return { gas: g.gasMass! / (g.gasMass! + g.stellarMass), births: g.phases ? g.phases.mH2 / g.phases.depletion : 0 };
}
/** Absolute edits and pre-G1 links should open at the requested angle.
 * Thereafter the residual stays fixed as the user changes the mass model. */
export function absolutePitchOffset(p: ProceduralGalaxyParams): number {
  const base = new GalaxyPotential({ ...galaxyInput(p), pitchOffsetDeg: 0 });
  return p.pitchDeg - base.pitchRad * 180 / Math.PI;
}
