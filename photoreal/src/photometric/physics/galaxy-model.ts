import { gasMasses } from './gas/masses';
import sed from '../default_sed_v2.json';
import type { ProceduralGalaxyParams } from '../types';
import { GalaxyPotential, type GalaxyInput } from './potential';
import { abundanceMatch, spiralHaloMass } from './halo';
import { SCENE_RD } from './units';

// Leave G0 images in place pending S5 and merger checks (tools/dust/G1b.md).
// The HUD uses physical unit metadata in either mode.
// D1 catalogue remains independently reproducible in the G0 regression suite.
export const USE_D1_DUST = false;
// Fixed for the renderer lifetime, including device recovery.
const query = new URLSearchParams(globalThis.location?.search);
export const USE_GAS_FIELD = query.get('g2') === '1';
export const USE_GALAXY_POTENTIAL = query.get('g1b') === '1';

function solarML(logAge: number): number {
  const g = sed.grids;
  return g.mass_to_light_r_solar[g.log10_z_solar.indexOf(0)]![g.log10_age_yr.indexOf(logAge)]!;
}

const old = solarML(10), disc = solarML(9.5), young = solarML(8.1);

/** Mix solar-metallicity reference SSPs by surviving
 * mass. Luminosities add, so weight L/M before inverting once for the scene. */
export function stellarBudget(p: ProceduralGalaxyParams) {
  const bulgeFraction = Math.max(0, Math.min(1, p.bulge));
  const activity = Math.max(0, Math.min(1, p.knots * (p.gasFraction == null ? 1 : .6 + p.gasFraction)));
  const recent = 0.025 * activity;
  const discLight = (1 - recent) / disc + recent / young;
  const lightPerMass = bulgeFraction / old + (1 - bulgeFraction) * discLight;
  // Dark calibration scenes still need a finite coordinate frame.
  const stellarMass = Math.max(1, p.intrinsicLum1e6LsunR * 1e6 / lightPerMass);
  const bulgeLight = bulgeFraction / old / lightPerMass;
  const recentLight = (1 - bulgeFraction) * recent / young / lightPerMass;
  return { stellarMass, bulgeFraction, bulgeLight, recentLight, activity, discML: 1 / discLight };
}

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
  const phases = physical ? gasMasses(stellarMass, bulgeFraction, p.knots, seed, p.quenchRadius) : null;
  if (phases && p.gasFraction != null) {
    const f = Math.max(0, Math.min(.95, p.gasFraction));
    const scale = stellarMass * f / ((1 - f) * (phases.mHI + phases.mH2));
    phases.mHI *= scale;
    phases.mHIH *= scale;
    phases.mH2 *= scale;
  }
  return {
    ...(phases ? { physical, phases, anchor: p.kpcPerUnit } : {}),
    stellarMass, bulgeFraction, seed, m200,
    haloPrior: bulgeFraction > 0.5 ? 'moster' : 'spiral',
    gasMass: phases ? phases.mHI + phases.mH2 : stellarMass * (p.gasFraction == null
      ? (1 - bulgeFraction) * .25 * activity : p.gasFraction / Math.max(.05, 1 - p.gasFraction)),
    barLengthRd: Math.max(0.25, p.barLen) / SCENE_RD,
    // Q_T(a) = 2 amplitude / Vc². Dilution by a hot central component.
    barStrength: .19 * p.bar * (1 - bulgeFraction),
    barCrRatio: 1.08 + .23 * (1 - p.bar) + .18 * (p.gasFraction ?? .2),
    arms: Math.max(1, Math.round(p.arms)),
    armStrength: p.arms > 0 ? 0.05 * p.armStrength : 0,
    pitchOffsetDeg: p.pitchOffsetDeg ?? 0,
  };
}

/** Absolute edits and pre-G1 links should open at the requested angle.
 * Thereafter the residual stays fixed as the user changes the mass model. */
export function absolutePitchOffset(p: ProceduralGalaxyParams): number {
  const base = new GalaxyPotential({ ...galaxyInput(p), pitchOffsetDeg: 0 });
  return p.pitchDeg - base.pitchRad * 180 / Math.PI;
}
