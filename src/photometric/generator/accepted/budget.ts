/** Stellar mass and shares of light of the accepted generator, as in f69cebb74. */
import type { ProceduralGalaxyParams } from '../../types';
import { discAge as nowAge, MASS_NORMALIZATION as NOW, stellarML as nowML } from '../../physics/mass-to-light';

/** Mass to light on the scale of that time: diet Salpeter, 0.70 of the table. */
export const SCALE = .70, stellarML = (age: number, z: number) => nowML(age, z) * SCALE / NOW;
export const discAge = (ml: number, z: number) => nowAge(ml * NOW / SCALE, z);
const solarML = (age: number) => stellarML(age, 0);

const old = () => solarML(10), disc = () => stellarML(9.76, 0), young = () => solarML(8.1);

/** r light (L_sun) of one solar mass of its stars. */
export const acceptedLightPerMass = (p: ProceduralGalaxyParams) => { const q = { ...p, intrinsicLum1e6LsunR: 1e4 }; return 1e10 / acceptedBudget(q).stellarMass; };
/** Mix solar-metallicity reference SSPs by surviving mass. Luminosities add, so weight L/M before inverting once for the scene. */
export function acceptedBudget(p: ProceduralGalaxyParams) {
  const tOld = old(), tDisc = disc(), tYoung = young();
  const bulgeFraction = Math.max(0, Math.min(1, p.bulge));
  const activity = Math.max(0, Math.min(1, p.knots * (p.gasFraction == null ? 1 : .6 + p.gasFraction)));
  // Hold the recent-to-field light ratio fixed when ageing the underlying
  // tDisc. Convert the reference mass odds through the two SSP M/Ls.
  const reference = .025 * activity;
  const recent = reference / (reference + (1 - reference) * tDisc / solarML(9.5));
  const spheroid = Math.max(0, Math.min(1, (bulgeFraction - .6) / .26));
  const oldML = tDisc + (tOld - tDisc) * spheroid * spheroid * (3 - 2 * spheroid);
  const discLight = (1 - recent) / oldML + recent / tYoung;
  const lightPerMass = bulgeFraction / tOld + (1 - bulgeFraction) * discLight;
  // Dark calibration scenes still need a finite coordinate frame.
  const stellarMass = Math.max(1, p.intrinsicLum1e6LsunR * 1e6 / lightPerMass);
  const bulgeLight = bulgeFraction / tOld / lightPerMass;
  const recentLight = (1 - bulgeFraction) * recent / tYoung / lightPerMass;
  return { stellarMass, bulgeFraction, bulgeLight, recentLight, activity, discML: 1 / discLight };
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Star-formation activity of an isolated galaxy spec. */
export function sfActivityOf(params: ProceduralGalaxyParams): number {
  const mergerGasSf = smooth(0.0, 0.45, params.mergerSep ?? 0) * Math.max(params.knots, 0.65);
  return params.scaffoldOnly
    ? 0.0
    : Math.min(
        1.0,
        Math.max(
          Math.max(params.knots, 0.0),
          (params.collisionalRing ?? 0) * 0.85,
          (params.ramPressure ?? 0) * 0.80,
          mergerGasSf,
        ),
      );
}

/** Shares of the recent light that its pictures drew as clusters and as H II regions: the compact phase is a small part of a population of
 * 126 Myr. The remaining light belongs to dispersed disc stars. */
export const COMPACT = { ob: .22, hii: .16 };
/** Share of the light in the recent population's active sites. */
export function recentShare(p: ProceduralGalaxyParams, budget = acceptedBudget(p)): number {
  const disc = 1 - budget.bulgeLight;
  // Only a fraction of the recent population is still in active sites.
  // Use 5 Myr of overlap in a 20 Myr cloud cycle (Kim et al. 2022)
  // as a fiducial duty cycle, rising towards continuous bursts.
  const burst = Math.max(p.gasFraction ?? 0, p.clumpVdi ?? 0, p.collisionalRing ?? 0);
  const duty = .25 + .75 * Math.min(1, Math.max(0, burst));
  return duty * Math.min(disc * .32, budget.recentLight + disc * .16 * Math.max(0, sfActivityOf(p) - budget.activity));
}
