import { broken } from '../../../../core/result';
import { lightFor } from '../physics/galaxy-model';
import { SCENE_RD } from '../../../../core/physics/dynamics/units';
import type { GalaxyScenarioSpec } from '../presets/index';
import type { ProceduralGalaxyParams } from '../types';
import type { ObsState } from '../obs';
import { DEG, ARCSEC, type MeasuredGalaxy, FREE_BY_CLASS, BAR_BY_CLASS, THIN_HZ_PER_THICK, KNOTS_NEUTRAL, REAL_GALAXIES } from './real-galaxies';

export const INEXPRESSIBLE: Record<string, string[]> = {
  real_m31: [
    'The 10 kpc star-forming ring and the 5.6/15.1 kpc dust rings: `ring` adds a stellar ring of at most ~6 % of the ' +
      'disc light, at the bar resonance when barred; the gas, dust and H II follow the exponential gas profiles, not a ring.',
    'The ring radius: with a bar the ring sits at the engine resonance (ctx.rings), and `ringR` is ignored.',
    'The inner star-formation deficit (60 % of SF in the 10 kpc ring): H2 is a single exponential, so SF peaks at the centre.',
    'The offset and the split of the ring near M32.',
    'The HI warp: the engine warp bends the stellar disc from the optical edge (R25); there is no gas-only warp and no onset radius.',
    'The satellites M32 and M110: `companions` spawns generic dwarfs at random positions; there is no placed satellite.',
    'Separate thin and thick disc scale lengths and heights (one `thick`).',
    'The giant stellar stream and other halo substructure.',
    'The measured metallicity gradient: abundances follow the engine mass-metallicity prior.',
    'The measured HI mass: the engine re-derives it from the optical size, so the gas-fraction input can set the SFR (via H2) but not HI.',
  ],
  real_m33: [
    'The HI warp from 8 kpc and the outer disc (stellar scale length ~6 kpc beyond the inner 1.8 kpc disc): one exponential, one warp onset at the optical edge.',
    'The weak central bar: no measured length, and `bar` adds a stellar bar the galaxy does not show in light.',
    'The measured flat metallicity gradient and small scatter: abundances follow the engine prior.',
    'The measured HI mass and extent (1.53e9 Msun to 23 kpc): HI follows the optical size.',
  ],
  real_lmc: [
    'The intrinsic disc ellipticity (0.31) and the off-centre bar: the disc is axisymmetric and the bar is centred.',
    'The single dominant arm is drawn as an engine arm pattern, not the observed one-armed tidal structure.',
    'The tidal interaction with the SMC and the Milky Way (Magellanic Bridge and Stream).',
    'The thick, flared, warped disc (van der Marel 2004): one thickness and the optical-edge warp only.',
    'Perspective across a 10 deg field: the orbit camera is a pinhole, but the galaxy is drawn at one distance scale.',
  ],
  real_ngc4565: [
    'One bulge approximates both the boxy bar and the compact pseudobulge. Their scale heights cannot be specified separately.',
    'The narrow dust lane, molecular ring and warped outer HI layer have no independent profiles. HI mass follows optical size.',
    'NGC 4562 has no placed satellite representation.',
  ],
  real_m106: [
    'Jet-driven shocks produce the anomalous H-alpha, X-ray and radio arms (Wilson et al. 2001, ApJ 560, 689). The two ' +
      'stellar arms exclude these shocks. A generic AGN jet cannot trace their curved paths.',
    'The nuclear maser disc and NGC 4248 are absent. HI mass and radius follow optical size.',
  ],
  real_m51: [
    'NGC 5195: the static companion (`mergerSep`) is placed by an orbital angle, not at the measured sky position, and ' +
      'the tidal bridge and the arm it perturbs need the dynamical merger, whose orbit is not measured.',
    'The m = 1 and m = 3 modes (Colombo et al. 2014) and the arm-to-arm asymmetry.',
    'The measured HI mass and tidal HI tail: HI follows the optical size.',
  ],
};

// source: tools/build/real-galaxies/solve.ts
export const SOLVED: Record<string, { pitchRequestDeg: number; gasFraction: number; dust: number }> = {
  real_m31: { pitchRequestDeg: 4.5, gasFraction: 0.02249, dust: 0.9318 },
  real_m33: { pitchRequestDeg: 29.787, gasFraction: 0.44506, dust: 0.72 },
  real_lmc: { pitchRequestDeg: 23.685, gasFraction: 0.49042, dust: 0.72 },
  real_ngc4565: { pitchRequestDeg: 12.353, gasFraction: 0.04996, dust: 1.6300 },
  real_m106: { pitchRequestDeg: 9.64, gasFraction: 0.08959, dust: 1.377 },
  real_m51: { pitchRequestDeg: 18.211, gasFraction: 0.2928, dust: 0.72 },
};

export function skyOffsetArcsec(g: MeasuredGalaxy, raDeg: number, decDeg: number): [number, number] {
  const d0 = g.decDeg * DEG, d = decDeg * DEG, da = (raDeg - g.raDeg) * DEG;
  const cosc = Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(da);
  const east = Math.cos(d) * Math.sin(da) / cosc;
  const north = (Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(da)) / cosc;
  return [east / ARCSEC, north / ARCSEC];
}

export function discOrientation(g: MeasuredGalaxy): { winding: 1 | -1; paDeg: number } {
  const wrap = (a: number) => ((a % 360) + 360) % 360;
  const plus = Math.abs(wrap(g.nearSidePaDeg - (g.recedingPaDeg - 90))) < 1e-6;
  if (!plus && Math.abs(wrap(g.nearSidePaDeg - (g.recedingPaDeg + 90))) > 1e-6) {
    broken(`${g.id}: near side must lie on the minor axis`, RangeError);
  }
  return plus ? { winding: 1, paDeg: wrap(270 - g.recedingPaDeg) } : { winding: -1, paDeg: wrap(90 - g.recedingPaDeg) };
}

export function barInPlaneDeg(g: MeasuredGalaxy): number {
  if (!g.bar) return 0;
  const { winding } = discOrientation(g);
  const xPa = winding > 0 ? g.recedingPaDeg : g.recedingPaDeg + 180;
  const yPa = winding > 0 ? g.recedingPaDeg - 90 : g.recedingPaDeg + 90;
  const e = (pa: number, s: number) => [Math.sin(pa * DEG) * s, Math.cos(pa * DEG) * s];
  const ex = e(xPa, 1), ey = e(yPa, Math.cos(g.inclinationDeg * DEG));
  const target = [Math.sin(g.bar.skyPaDeg * DEG), Math.cos(g.bar.skyPaDeg * DEG)];
  const cross = (a: number[], b: number[]) => a[0]! * b[1]! - a[1]! * b[0]!;
  const t = Math.atan2(-cross(ex, target), cross(ey, target));
  const deg = t / DEG;
  return ((deg + 90) % 180 + 180) % 180 - 90;
}

export function realGalaxyStructure(g: MeasuredGalaxy): Partial<ProceduralGalaxyParams> {
  const kpcPerUnit = g.discScaleLengthKpc / SCENE_RD;
  const unit = (kpc: number) => kpc / kpcPerUnit;
  const solved = SOLVED[g.id]!;
  const { winding } = discOrientation(g);
  return {
    kpcPerUnit,
    seed: g.catalogueNumber,
    bulge: g.bulgeMassFraction,
    bulgeSize: unit(g.bulgeReKpc),
    // source: ESTIMATE, free 3D bulge flattening
    bulgeFlat: 0.7,
    sersicN: g.bulgeSersicN,
    bpPseudobulge: g.boxyPeanutShare,
    thick: unit(g.discScaleHeightKpc) / THIN_HZ_PER_THICK,
    halo: g.haloLightFraction,
    arms: g.arms,
    pitchDeg: solved.pitchRequestDeg,
    ...FREE_BY_CLASS[g.armClass],
    bar: g.bar ? BAR_BY_CLASS[g.barClass] : 0,
    barLen: g.bar ? unit(g.bar.halfLengthKpc) : 0.55,
    barAngleDeg: barInPlaneDeg(g),
    ring: g.ringsKpc.length ? 0.6 : 0,
    ringR: g.ringsKpc.length ? unit(g.ringsKpc[Math.floor(g.ringsKpc.length / 2)]!) : 1,
    nRings: 1,
    winding,
    gasFraction: solved.gasFraction,
    knots: KNOTS_NEUTRAL,
    // source: makers/cosmos/galaxy/physics/data/gas/parameters.json dustRef
    dust: solved.dust,
    ...(g.gasOH ? { gasOH: g.gasOH } : {}),
    warpStrength: 0,
    lopsidedM1: 0,
    companions: 0,
  };
}

export function withMeasuredMass(p: ProceduralGalaxyParams, stellarMassMsun: number): ProceduralGalaxyParams {
  return { ...p, intrinsicLum1e6LsunR: lightFor(p, stellarMassMsun) / 1e6 };
}

export function realGalaxyObs(g: MeasuredGalaxy): Partial<ObsState> {
  return { distanceMpc: g.distanceMpc, redshiftZ: 0, enableForegroundStars: true };
}

export function realGalaxyCamera(g: MeasuredGalaxy) {
  return { inclDeg: g.inclinationDeg, azDeg: 0, paDeg: discOrientation(g).paDeg, zoom: 1 };
}

export function realGalaxyScenarios(
  base: (overrides: Partial<ProceduralGalaxyParams>) => ProceduralGalaxyParams,
  obs: (overrides: Partial<ObsState>) => Partial<ObsState>,
): GalaxyScenarioSpec[] {
  return REAL_GALAXIES.map(g => ({
    id: g.id,
    family: 'galaxies',
    label: g.label,
    params: withMeasuredMass(base(realGalaxyStructure(g)), g.stellarMassMsun),
    camera: realGalaxyCamera(g),
    obsPatch: obs(realGalaxyObs(g)),
  }));
}
