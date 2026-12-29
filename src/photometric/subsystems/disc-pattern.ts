import type { HiiPopulation } from '../volume/hii-clusters';
import type { RemnantPopulation } from '../volume/remnants';
import type { AnalyticDiscGas } from '../physics/gas/gas-field';
import { MILKY_WAY } from '../milky-way';
import { unevenArms, unevenParams, type UnevenTable } from '../physics/gas/uneven';
import { galaxyInput, USE_D1_DUST, USE_GAS_FIELD, USE_GALAXY_POTENTIAL } from '../physics/galaxy-model';
import { GalaxyPotential, sampleTable } from '../physics/potential';
import { MYR_PER_KPC_PER_KMS, SCENE_RD } from '../physics/units';
import { TIERS } from '../generated/config';
import defaults from '../procedural_defaults.json';
import { smoothstep01 } from '../physics/smooth';
import { randF32 } from '../../core/rng';
import { STREAM_PHOTO_DUST, STREAM_PHOTO_VARIATION } from '../../core/streams';
import localPlane from '../physics/data/local-plane.json';
import { params as gasPriors } from '../physics/data/params';
import type { ProceduralGalaxyParams, QualityTierId } from '../types';

export interface ArmVariation {
  pitchMult: number;
  amp: number;
  phase: number;
  rMax: number;
  wave: number;
  beat: number;
  wiggleAmp: number;
  wiggleFreq: number;
  wigglePhase: number;
}

export interface SpurVariation {
  armIdx: number;
  r0: number;
  length: number;
  launchTanPitch: number;
  shearFactor: number;
  amp: number;
  meanderPhase: number;
  launch?: number;
  curve?: ReturnType<typeof spurCurve>;
  kinematics?: ReturnType<typeof evalSpiralKinematics>;
}

/** Major outer-disc spiral arm bifurcation / branch (M51-type secondary arm forks). */
export interface ArmBranchVariation {
  parentArmIdx: number;
  forkPhase?: number;
  rFork: number;
  rMax: number;
  tanPitchBranch: number;
  amp: number;
  wigglePhase: number;
}

/**
 * Tier-3 Proto-Cluster Hub in a 3-Tier Soneira-Peebles Multiplicative Fractal Hierarchy
 * (Elmegreen & Efremov 1997).
 * Shared across Dust GMCs, H II Blisters, Young OB Clusters, and Resolved Supergiant Stars!
 */
export interface SfComplexHub {
  rShock: number;
  phiShock: number;
  tangentAngle: number;
  radius: number;
  massWeight: number;
  gmaScale: number;
  armIdx: number;
  isSpurOrBranch: boolean;
}

/** Ragged harmonic supernova/OB-wind cleared ISM superbubble cavity (sizes hand-set, unverified). */
export interface SuperbubbleCavity {
  parentRank?: number;
  z?: number;
  x: number;
  y: number;
  radius: number;
  harmA2: number;
  harmP2: number;
  harmA3: number;
  harmP3: number;
  aspect: number;
  angleRad: number;
}

/** Swing-amplified finite-arc wavelet (Julian & Toomre 1966 / Elmegreen 1982 flocculent fleece). */
export interface FlocWavelet {
  r0: number;
  phi0: number;
  dPhiHalf: number;
  sigR: number;
  tanPitchLocal: number;
  amp: number;
}

/**
 * 3D spatial anchor emitted by L0 Globular Clusters (`kind = 0`), Young OB Associations (`kind = 1`),
 * and Giant H II Complexes (`kind = 2`) so `CameraStarfieldRefiner` resolves thousands of King/Plummer
 * RGB + Horizontal-Branch + Blue-Straggler stars, EFF fractal OB trapezia, and reflection nebulae on zoom!
 */
export interface ClusterNebulaAnchor {
  x: number;
  y: number;
  z: number;
  radius: number;
  lum1e6Lsun: number;
  logAge: number;
  logZ: number;
  /** 0 = Globular Cluster (King/Plummer), 1 = Young OB / SSC (EFF + binaries), 2 = Giant H II Rosette. */
  kind: 0 | 1 | 2;
  /** Slot of this young anchor's emitted macro donor in the same generated model. */
  macroRootSlot?: number;
}

export const BAR_TIP_Y = defaults.bar_and_rings.bar_tip_y;
export const BAR_HOOK_U = defaults.bar_and_rings.bar_hook_u;
export const BAR_TIP_R = Math.hypot(1.0, BAR_TIP_Y);
export const BAR_TIP_PHASE = Math.atan(BAR_TIP_Y);

export { smoothstep01 };

/** Quartic bar-tip hook lateral offset at u = |x|/bLen in units of bLen (Rosse ADR 0129). */
export function barHook(u: number): number {
  if (u <= BAR_HOOK_U) return 0;
  const t = (u - BAR_HOOK_U) / (1.0 - BAR_HOOK_U);
  return BAR_TIP_Y * t * t * t * t;
}

/** Derivative d(barHook)/du for exact C1 bar-spline tangent quaternion orientation. */
export function barHookDeriv(u: number): number {
  if (u <= BAR_HOOK_U) return 0;
  const t = (u - BAR_HOOK_U) / (1.0 - BAR_HOOK_U);
  return (4.0 * BAR_TIP_Y * t * t * t) / (1.0 - BAR_HOOK_U);
}

/**
 * C-infinity generalized variable-pitch bar-departure winding integral at u = ln(R / r0) >= 0.
 * At `wBar = 1` (`bar >= 0.65`), matches Rosse ADR 0121 bit-for-bit (`p0 = 0.5*p, b = p`).
 * As `wBar -> 0` (`bar -> 0`), smoothly converges to pure logarithmic spiral `u / tan(p)` with ZERO step jump!
 */
export function barWindingCpu(pRad: number, u: number, wBar = 1.0): number {
  const pClamped = Math.min(Math.max(pRad, 0.07), 1.05);
  const wb = Math.min(Math.max(wBar, 0.0), 1.0);
  const uc = Math.min(Math.max(u, 0.0), 0.5);
  const tail = Math.max(u - uc, 0.0) / Math.tan(pClamped);
  if (wb < 1e-4) {
    return uc / Math.tan(pClamped) + tail;
  }
  const p0 = (1.0 - 0.5 * wb) * pClamped;
  const b = wb * pClamped;
  return (Math.log(Math.sin(p0 + b * uc)) - Math.log(Math.sin(p0))) / b + tail;
}

export const useDustColumn = (equilibriumGas: boolean) => USE_D1_DUST || equilibriumGas || USE_GALAXY_POTENTIAL;

export interface GalaxyStructureContext {
  /** Population sites already transported by independent progenitor maps. */
  placedPopulations?: boolean;
  galaxies?: import('../volume/scene').VtGalaxy[];
  /** The galaxy has no gas: its tables only give the octree a frame and scales, and nothing is read from them (procedural.ts withFrame). */
  gasFree?: boolean;
  /** What makes this disc uneven (physics/gas/uneven.ts); absent where it is even. */
  uneven?: UnevenTable | null;
  // The LOD worker has its own URL. Carry the scene's dust choice with it.
  readonly useDustColumn: boolean;
  gas: AnalyticDiscGas | null;
  readonly equilibriumGas: boolean;
  readonly warpStart?: number;
  /** Bend-over of the warp, per scene unit^2 (default 0.45). */
  readonly warpLimit?: number;
  readonly units: { kpcPerUnit: number; m200Solar: number };
  readonly potential: GalaxyPotential | null;
  readonly rings: { x2: number; inner: number; outer: number } | null;
  params: ProceduralGalaxyParams;
  armsEff: number;
  winding: 1 | -1;
  tanPitch: number;
  barAngleRad: number;
  warpAngleRad: number;
  ramAngleRad: number;
  wBar: number;
  wEllip: number;
  wFlocc: number;
  rCoreRot: number;
  rCorotation: number;
  omegaPattern: number;
  arms: ArmVariation[];
  spurs: SpurVariation[];
  armBranches: ArmBranchVariation[];
  flocWavelets: FlocWavelet[];
  sfComplexes: SfComplexHub[];
  superbubbles: SuperbubbleCavity[];
  /** Young clusters with a nebula of their own (volume/hii-clusters.ts). Plain data for the worker. */
  hii?: HiiPopulation;
  /** Supernova remnants, pulsar nebulae and wind bubbles (volume/remnants.ts). Plain data for the worker. */
  remnants?: RemnantPopulation;
  /** Corrugation of the gas layer and the stars born from it (evalCorrugationZ). Plain data for the worker. */
  corrugation: Corrugation;
  anchors: ClusterNebulaAnchor[];
  /** Where the young stars of a gas disc are (physics/young-stars.ts). */
  young?: Float32Array;
  /** log10 age (yr) of each of its rows. */
  youngStars?: Float32Array;
  /** Where each of them stands in its layer (physics/young-stars.ts `stand`). */
  youngStand?: Float32Array;
  /** Disc light by radius and age (physics/stellar-ages.ts), kept by the generator. */
  lightAges?: Float64Array;
}

export function tierBudgets(
  tier: QualityTierId | undefined,
  interactiveScrub = false,
): {
  nStellarMacro: number;
  nDustMacro: number;
  baseResolvedStars: number;
  octreeDynamicCap: number;
} {
  const budget = interactiveScrub ? TIERS.scrub : TIERS[tier ?? 'desktop_96k'] ?? TIERS.desktop_96k;
  return { ...budget };
}

export function boxMullerF32(u1: number, u2: number): number {
  const r = Math.sqrt(-2.0 * Math.log(Math.max(u1, 1e-7)));
  return r * Math.cos(2.0 * Math.PI * u2);
}

export function quatFromTangentAndNormal(
  tx: number,
  ty: number,
  tz: number,
  uzx = 0,
  uzy = 0,
  uzz = 1,
): [number, number, number, number] {
  const tn = Math.max(Math.hypot(tx, ty, tz), 1e-8);
  const x0 = tx / tn;
  const x1 = ty / tn;
  const x2 = tz / tn;

  // Local z = normal orthogonalised against x
  const dotXZ = x0 * uzx + x1 * uzy + x2 * uzz;
  let z0 = uzx - dotXZ * x0;
  let z1 = uzy - dotXZ * x1;
  let z2 = uzz - dotXZ * x2;
  const zn = Math.hypot(z0, z1, z2);
  if (zn < 1e-5) {
    z0 = 0;
    z1 = 0;
    z2 = 1;
  } else {
    z0 /= zn;
    z1 /= zn;
    z2 /= zn;
  }
  // Local y = z cross x
  const y0 = z1 * x2 - z2 * x1;
  const y1 = z2 * x0 - z0 * x2;
  const y2 = z0 * x1 - z1 * x0;

  // Columns [x, y, z] -> quaternion [qx, qy, qz, qw]
  const m00 = x0;
  const m01 = y0;
  const m02 = z0;
  const m10 = x1;
  const m11 = y1;
  const m12 = z1;
  const m20 = x2;
  const m21 = y2;
  const m22 = z2;
  const tr = m00 + m11 + m22;
  let qx = 0;
  let qy = 0;
  let qz = 0;
  let qw = 1;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1.0) * 2;
    qw = 0.25 * s;
    qx = (m21 - m12) / s;
    qy = (m02 - m20) / s;
    qz = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2;
    qw = (m21 - m12) / s;
    qx = 0.25 * s;
    qy = (m01 + m10) / s;
    qz = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2;
    qw = (m02 - m20) / s;
    qx = (m01 + m10) / s;
    qy = 0.25 * s;
    qz = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2;
    qw = (m10 - m01) / s;
    qx = (m02 + m20) / s;
    qy = (m12 + m21) / s;
    qz = 0.25 * s;
  }
  const qn = Math.max(Math.hypot(qx, qy, qz, qw), 1e-8);
  return [qx / qn, qy / qn, qz / qn, qw / qn];
}

/** Arms, spurs, bar and layers of a galaxy, and the model of its masses; the gas in it comes on top (galaxy-field.ts). */
export function discPattern(given: ProceduralGalaxyParams, isolated = true, patternOnly = false): { ctx: GalaxyStructureContext; model: GalaxyPotential } {
  const params = unevenParams(given);
  const seed = params.seed >>> 0;
  const armsEff = params.unrestricted
    ? Math.max(0, Math.ceil(params.arms))
    : Math.min(Math.max(0, Math.ceil(params.arms)), 8);
  const winding: 1 | -1 = (params.winding ?? 1) < 0 ? -1 : 1;
  // A single axisymmetric equilibrium cannot describe an expanding
  // collision front, an inclined second disc or an accelerating ICM wake.
  // Keep the host and the displaced gas on the same mass convention.
  const gasBacked = USE_GAS_FIELD && !params.collisionalRing && !params.polarRing && !params.ramPressure;
  const equilibrium = isolated && gasBacked;
  const model = new GalaxyPotential(galaxyInput(params, gasBacked));
  const potential = USE_GALAXY_POTENTIAL ? model : null;
  const requested = Math.min(Math.max(params.pitchDeg, 4.5), 58) * Math.PI / 180;
  // Where the molecular model supplies a rotation curve, partially
  // couple the pattern to its swing pitch. G1b carries its own residual.
  const pitchRad = potential?.pitchRad ?? (model.profiles && !params.tidalProgenitor ? .8 * requested + .2 * model.pitchRad : requested);
  const tanPitch = Math.tan(pitchRad);

  // Combine params.vary AND params.flocc continuously so the Flocculence slider is NEVER dead!
  const floccClamped = Math.min(Math.max(params.flocc, 0.0), 1.0);
  const baseVary = params.vary !== undefined ? Math.min(Math.max(params.vary, 0.0), 1.5) : 0.42;
  const vary = params.scaffoldOnly
    ? 0.0
    : Math.min(baseVary * (0.68 + 0.75 * floccClamped) + 0.34 * floccClamped, 1.55);

  // Continuous C1 morphological blend weights (zero boolean cliffs!)
  const wBar = smoothstep01(0.0, 0.65, params.bar);
  const armAct = params.armStrength * smoothstep01(0, 1, params.arms);
  const wEllip = smoothstep01(0.58, 0.86, params.bulge) * (1.0 - smoothstep01(0.0, 0.28, armAct));
  const wFlocc = params.scaffoldOnly ? 0.0 : smoothstep01(0.45, 0.90, floccClamped);

  // The bar and the spiral can rotate independently. Use the outermost
  // ILR for x2 orbits when the bar has a double resonance.
  const { cr, ilr, olr } = model.resonances;
  const scale = model.kpcPerUnit;
  const rings = potential && cr.length && ilr.length && olr.length ? {
    x2: ilr[ilr.length - 1]! / scale, inner: cr[0]! / scale, outer: olr[0]! / scale,
  } : null;
  // Flat-core reference for G0 comparisons.
  const rCoreRot = Math.max(0.14, 0.32 - 0.14 * Math.min(params.bulge, 1.0));
  const rBarTipFull = Math.max(params.barLen, 0.25) * BAR_TIP_R;
  // The dimensionless fallback uses the potential's 3 Rd pattern,
  // moving out toward 4 Rd as the longer bar takes over.
  const freeCr = 3 * SCENE_RD + .2 * floccClamped;
  const legacyCr = freeCr + wBar * (Math.max(1.28 * rBarTipFull, 4 * SCENE_RD) - freeCr);
  const time = params.stellarTimeMyr ?? 0;
  const shear = model.sample('gamma', 2 * model.rd);
  const rCorotation = potential
    ? potential.findResonances(potential.omegaSpiral).cr[0]! / scale
    : legacyCr;
  const omegaPattern = potential?.omegaSpiral ?? 1.0 / Math.hypot(rCorotation, rCoreRot);

  const arms: ArmVariation[] = [];
  const nA = Math.max(1, armsEff);
  let basePitchMult = 1.0;
  for (let k = 0; k < nA; k++) {
    const idx = 100 + k;
    const g0 = boxMullerF32(
      randF32(seed, STREAM_PHOTO_VARIATION, idx, 0),
      randF32(seed, STREAM_PHOTO_VARIATION, idx, 1),
    );
    if (k === 0) basePitchMult = 1 + 0.09 * vary * g0;
    const pm = k === 0 ? basePitchMult : basePitchMult * (1 + 0.11 * vary * g0);
    const amp = 1.0 - 0.25 * Math.min(vary, 1.0) * randF32(seed, STREAM_PHOTO_VARIATION, idx, 2);
    const gPh = boxMullerF32(
      randF32(seed, STREAM_PHOTO_VARIATION, idx, 3),
      randF32(seed, STREAM_PHOTO_VARIATION, idx, 4),
    );
    const phase = 0.14 * vary * gPh;
    const rMax = 2.95 + 1.35 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 5);
    const wiggleAmp = 0.15 * vary * randF32(seed, STREAM_PHOTO_VARIATION, idx, 6);
    const wiggleFreq = 1.6 + 2.2 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 7);
    const wigglePhase = 2 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, idx, 8);
    // Two winding packets per sector. Differential pattern speeds give
    // a finite beat envelope. Phase is in radians, time in Myr.
    const beat = wigglePhase + time * (.012 + .006 * gPh);
    const wave = Math.sqrt(vary) * (1 + .42 * smoothstep01(.3, .7, vary)) * (.8 + .2 * shear) * (.75 + .25 * Math.cos(beat));
    arms.push({ pitchMult: pm, amp: amp * smoothstep01(k,k+1,params.arms),
      phase, rMax, wiggleAmp, wiggleFreq, wigglePhase, wave, beat });
  }

  unevenArms(params, arms);

  // Quasi-periodic Poisson-clustered Kim & Ostriker (2002, 2006) magneto-Jeans sheared feathers (30-55 deg to arm!)
  const rBarMin = 0.18 * (1.0 - wBar) + wBar * (rBarTipFull + 0.04);
  const rSpurMax = Math.max(rBarMin + 0.45, Math.min(rCorotation * 0.96, 3.05));
  const spurs: SpurVariation[] = [];
  const spursPerArm = 24;
  const nSpurs = params.scaffoldOnly ? 0 : Math.min(96, armsEff * spursPerArm);
  const armPitchDeg = (Math.atan(tanPitch) * 180) / Math.PI;
  for (let s = 0; s < nSpurs; s++) {
    const idx = 300 + s;
    const armIdx = Math.floor(s / spursPerArm);
    const jInArm = s % spursPerArm;
    const nInArm = spursPerArm;
    const clusterWarp = 0.075 * Math.sin(2.7 * jInArm + (seed % 37) * 0.21);
    const uJ = Math.min(
      Math.max(
        (jInArm + 0.5 + 0.92 * (randF32(seed, STREAM_PHOTO_VARIATION, idx, 0) - 0.5)) / nInArm + clusterWarp,
        0.015,
      ),
      0.985,
    );
    const r0 = rBarMin * Math.pow(rSpurMax / Math.max(rBarMin, 0.14), uJ);
    // Launch at +34..+54 deg steeper pitch than the host spiral arm so feathers cross the interarm cleanly!
    const deltaLaunchDeg = 34.0 + 20.0 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 1);
    const launchDeg = Math.min(armPitchDeg + deltaLaunchDeg, 74.0);
    const uLen = randF32(seed, STREAM_PHOTO_VARIATION, idx, 2);
    spurs.push({
      armIdx,
      r0,
      length: (0.20 + 0.56 * Math.pow(uLen, 1.28)) * (0.72 + 0.22 * r0),
      launchTanPitch: Math.tan((launchDeg * Math.PI) / 180),
      shearFactor: 0.48 + 0.45 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 3),
      amp: arms[armIdx]!.amp * (.62 + .38 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 4)),
      meanderPhase: 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, idx, 5),
    });
  }

  // Outer-disc spiral arm bifurcations / secondary branches (M51-type, 1-2 branches per primary arm)
  const armBranches: ArmBranchVariation[] = [];
  if (armsEff && !params.scaffoldOnly) {
    const nBranches = Math.min(8, armsEff * 2);
    for (let b = 0; b < nBranches; b++) {
      const idx = 520 + b;
      const parentArmIdx = Math.floor(b / 2);
      const rFork = Math.max(rBarMin + 0.35, 0.95 + 0.85 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 0));
      const branchDeltaDeg = 8.5 + 8.5 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 1);
      const branchPitchRad = Math.min(((armPitchDeg + branchDeltaDeg) * Math.PI) / 180, 1.15);
      armBranches.push({
        parentArmIdx,
        rFork,
        rMax: Math.min(rFork + 0.95 + 0.75 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 2), 3.35),
        tanPitchBranch: Math.tan(branchPitchRad),
        amp: arms[parentArmIdx]!.amp * (.48 + .24 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 3)),
        wigglePhase: 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, idx, 4),
      });
    }
  }

  // 96-wavelet Swing-Amplified flocculent fleece (Julian & Toomre 1966 / NGC 4414)
  const flocWavelets: FlocWavelet[] = [];
  if (!params.scaffoldOnly) {
    for (let w = 0; w < 96; w++) {
      const idx = 700 + w;
      const uR = randF32(seed, STREAM_PHOTO_VARIATION, idx, 0);
      const r0 = 0.24 + 2.95 * Math.pow(uR, 0.78);
      flocWavelets.push({
        r0,
        phi0: 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, idx, 1) - winding * time * .023 / (.35 + r0),
        dPhiHalf: (0.16 + 0.36 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 2)) / Math.sqrt(Math.max(r0, 0.35)),
        sigR: 0.052 + 0.036 * r0,
        tanPitchLocal: Math.max(0.14, tanPitch * (0.75 + 0.55 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 3))),
        amp: 0.55 + 0.45 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 4),
      });
    }
  }

  const ctxObj: GalaxyStructureContext = {
    useDustColumn: useDustColumn(equilibrium && !!model.profiles),
    gas: null,
    // A settled gas layer can orbit a spheroid. The stellar arm weight
    // must not switch an isolated dusty host to the merger sampler.
    equilibriumGas: equilibrium && !!model.profiles,
    ...(model.profiles?.ring ? { warpStart: MILKY_WAY.warp.startKpc / scale, warpLimit: MILKY_WAY.warp.limit }
      : model.profiles ? { warpStart: model.profiles.r25 / scale } : {}),
    units: { kpcPerUnit: scale, m200Solar: model.halo.m200 },
    potential,
    rings,
    params,
    armsEff,
    winding,
    tanPitch,
    barAngleRad: (params.barAngleDeg * Math.PI) / 180,
    warpAngleRad: ((params.warpAngleDeg ?? 25) * Math.PI) / 180,
    ramAngleRad: ((params.ramAngleDeg ?? 135) * Math.PI) / 180,
    wBar,
    wEllip,
    wFlocc,
    rCoreRot,
    rCorotation,
    omegaPattern,
    arms,
    spurs,
    armBranches,
    flocWavelets,
    sfComplexes: [],
    superbubbles: [],
    // Only gas-backed discs have a cold layer to corrugate.
    corrugation: corrugation(seed, model.profiles ? gasPriors.corrugationPc : 0, gasPriors.corrugationKpc),
    anchors: [],
  };

  // Store launch phases once rather than evaluating the same packets
  // thousands of times in the stellar, dust and nebular response kernels.
  // Launch conditions are shared by every sample along this feather.
  for (const sp of spurs) {
    sp.launch = spiralArmAngleAtR(ctxObj, sp.armIdx, sp.r0);
    sp.kinematics = evalSpiralKinematics(ctxObj, sp.r0);
    sp.curve = spurCurve(ctxObj, sp);
  }
  for (const br of armBranches) br.forkPhase = spiralArmAngleAtR(ctxObj, br.parentArmIdx, br.rFork);

  if (patternOnly) return { ctx: ctxObj, model };
  if (!params.scaffoldOnly) {
    // A seed fixes the material sites. Environment changes their sizes and
    // weights, never the mapping of a given birth ID into the catalogue.
    const n = 55 + Math.floor(76 * randF32(seed, STREAM_PHOTO_VARIATION, 1199, 0));
    const tier2Centers = [];
    const hubs = ctxObj.sfComplexes;
    const m = Math.max(1, Math.min(params.arms, armsEff));
    const m0 = Math.floor(m);
    const blend = smoothstep01(m0, m0 + 1, m);
    const strength = smoothstep01(0, 1, params.arms) * smoothstep01(0, .6, params.armStrength);
    for (let g = 0; g < n; g++) {
      const u = (lane: number) => randF32(seed, STREAM_PHOTO_VARIATION, 1200 + g, lane);
      const k = Math.floor(u(0) * m0);
      const next = Math.min(arms.length - 1, Math.floor(u(0) * (m0 + 1)));
      // Older feedback cavities retain the extended parent distribution.
      // Current star formation samples the shorter molecular scale length.
      const scattered = u(4) < .34;
      const site = (r: number, forming: boolean) => {
        const kin = evalSpiralKinematics(ctxObj, r);
        const arm = spiralArmAngleAtR(ctxObj, k, r);
        const target = arm + blend * (spiralArmAngleAtR(ctxObj, next, r) - arm);
        const fragment = flocWavelets[g % flocWavelets.length]!;
        const mix = scattered ? wFlocc : 0;
        const radius = r + mix * (fragment.r0 - r);
        // Only part of the star-forming gas is caught in the shock.
        // The rest forms stars throughout the disc, especially past
        // corotation. The seed fixes the phase during continuous edits.
        const capture = strength * kin.shockGate * (1 - .65 * smoothstep01(1, 2.1, r));
        const locked = forming ? smoothstep01(0, .35, capture - .85 * u(14)) : strength;
        const phi = (1 - locked) * 2 * Math.PI * u(forming ? 15 : 0) +
          locked * ((1 - mix) * (target + kin.dustPhaseRad) + mix * fragment.phi0);
        const tang = phi + winding * (Math.PI / 2 - pitchRad);
        const width = (.026 + .032 * radius) * (.6 + .8 * u(5));
        return { radius, phi, tang, width, shock: kin.shockGate };
      };
      const past = site(.18 + 2.78 * u(1) ** .87, false);
      tier2Centers.push({x: past.radius * Math.cos(past.phi), y: past.radius * Math.sin(past.phi),
        r: past.radius, r2: past.width, tang: past.tang});
      // Gamma(2) is the radial law of an exponential birth disc. A
      // smooth outer taper leaves a few distant complexes.
      const draw = -.51 * Math.log(Math.max(1e-8, u(1) * u(13)));
      const r = .12 + 3 * Math.tanh(draw / 3);
      const { radius, phi, tang, width, shock } = site(r, true);
      const mass = Math.exp(3.4 * u(2) - .62 * radius) * (.4 + .6 * shock);
      const children = 2 + Math.floor(4 * u(6));
      for (let j = 0; j < children; j++) {
        const id = 2000 + 6 * g + j;
        const along = width * (randF32(seed, STREAM_PHOTO_VARIATION, id, 0) - .5) * 3;
        const across = width * (randF32(seed, STREAM_PHOTO_VARIATION, id, 1) - .5);
        const rShock = Math.max(.08, radius + along * Math.sin(pitchRad) + across);
        hubs.push({rShock, phiShock: phi + winding * along * Math.cos(pitchRad) / radius,
          tangentAngle: tang, radius: width * .45, gmaScale: width, armIdx: k,
          isSpurOrBranch: scattered, massWeight: mass * (.2 + u(7 + j))});
      }
    }

    // Seed 64 irregular harmonic SF-cleared superbubble cavities (42 active complex bubbles + 22 sheared interarm relics)

    const bubbles: SuperbubbleCavity[] = [];
    const nActiveBub = Math.min(42, tier2Centers.length);
    for (let b = 0; b < nActiveBub; b++) {
      const tc = tier2Centers[b]!;
      const bId = 3100 + b;
      const kinB = evalSpiralKinematics(ctxObj, tc.r);
      const uAge = randF32(seed, STREAM_PHOTO_VARIATION, bId, 0);
      const driftPhi = kinB.driftPerUnitTime * (0.26 + 0.52 * uAge);
      const phiB = Math.atan2(tc.y, tc.x) + driftPhi;
      bubbles.push({
        x: tc.r * Math.cos(phiB),
        y: tc.r * Math.sin(phiB),
        radius: Math.min(Math.max(tc.r2 * (0.85 + 1.15 * uAge), 0.034), 0.13),
        harmA2: 0.16 + 0.14 * randF32(seed, STREAM_PHOTO_VARIATION, bId, 1),
        harmP2: 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, bId, 2),
        harmA3: 0.10 + 0.12 * randF32(seed, STREAM_PHOTO_VARIATION, bId, 3),
        harmP3: 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, bId, 4),
        aspect: 1.15 + 0.45 * uAge,
        angleRad: tc.tang,
      });
    }
    for (let b = 0; b < 22; b++) {
      const bId = 3200 + b;
      const rRel = 0.36 + 2.05 * Math.pow(randF32(seed, STREAM_PHOTO_VARIATION, bId, 0), 0.85);
      const phiRel = 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, bId, 1);
      bubbles.push({
        x: rRel * Math.cos(phiRel),
        y: rRel * Math.sin(phiRel),
        radius: 0.062 + 0.115 * randF32(seed, STREAM_PHOTO_VARIATION, bId, 2),
        harmA2: 0.20 + 0.14 * randF32(seed, STREAM_PHOTO_VARIATION, bId, 3),
        harmP2: 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, bId, 4),
        harmA3: 0.12 + 0.10 * randF32(seed, STREAM_PHOTO_VARIATION, bId, 5),
        harmP3: 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, bId, 6),
        aspect: 1.45 + 0.45 * randF32(seed, STREAM_PHOTO_VARIATION, bId, 7),
        angleRad: phiRel + winding * (Math.PI * 0.5 - 0.55),
      });
    }
    ctxObj.superbubbles = bubbles;
  }

  return { ctx: ctxObj, model };
}

/** Stable proposal index. Apply density as a luminosity weight at birth. */
export function sampleSfComplexHub(ctx: GalaxyStructureContext, u01: number): SfComplexHub | null {
  const hubs = ctx.sfComplexes;
  return hubs[Math.min(hubs.length - 1, Math.floor(u01 * hubs.length))] ?? null;
}

/** Azimuthal angle along outer-disc spiral arm bifurcation `br` at radius `r >= br.rFork`. */
export function evalArmBranchAngleAtR(
  ctx: GalaxyStructureContext,
  br: ArmBranchVariation,
  r: number,
  phaseShiftRad = 0,
): number {
  const phiFork = (br.forkPhase ?? spiralArmAngleAtR(ctx, br.parentArmIdx, br.rFork)) + phaseShiftRad;
  const u = Math.log(Math.max(r / Math.max(br.rFork, 0.15), 1.0));
  const wig = 0.045 * Math.sin(3.4 * u + br.wigglePhase) * smoothstep01(0.0, 0.22, u);
  return phiFork + ctx.winding * (u / Math.max(br.tanPitchBranch, 0.12) + wig);
}

/** Smoothly interpolated cylindrical radius of the hooked bar tip (`0.28` unbarred -> `bLen * BAR_TIP_R` barred). */
export function barTipRadius(ctx: GalaxyStructureContext): number {
  const rBarFull = Math.max(ctx.params.barLen, 0.25) * BAR_TIP_R;
  return 0.28 + ctx.wBar * (rBarFull - 0.28);
}

/** Smoothly interpolated azimuthal angle of the hooked bar tip feeding spiral arm `armK`. */
export function barTipAngle(ctx: GalaxyStructureContext, armK: number): number {
  const m = Math.max(1, Math.min(ctx.armsEff, ctx.params.arms));
  const hookPhi = ctx.wBar * ctx.winding * BAR_TIP_PHASE;
  return ctx.barAngleRad + (2.0 * Math.PI * (armK % m)) / m + hookPhi;
}

/**
 * Roberts (1969) / Egusa et al. (2009) dynamical spiral density-wave kinematics at radius `r`:
 * - `deltaOmega`: Omega(r) - Omega_p (>0 inside corotation, <0 outside corotation)
 * - `shockGate`: M_perp^2 / (1 + M_perp^2) in [0, 1] (vanishes smoothly at corotation R_CR!)
 * - `dustPhaseRad`: +chi * sgn(deltaOmega) * delta_0 * shockGate (inner concave shock inside R_CR!)
 * - `driftPerUnitTime`: downstream angular drift in radians per 20 Myr for G1
 */
export function evalSpiralKinematics(
  ctx: GalaxyStructureContext,
  r: number,
): {
  omega: number;
  kappa: number;
  deltaOmega: number;
  shockGate: number;
  dustPhaseRad: number;
  driftPerUnitTime: number;
} {
  const t = ctx.potential?.table;
  // Physical velocities require a kpc lever arm. The G0 path remains dimensionless.
  const rSafe = t ? Math.max(0, r) * ctx.units.kpcPerUnit : Math.max(r, 0.06);
  const omega = t ? sampleTable(t, 'omega', rSafe) : 1.0 / Math.hypot(rSafe, ctx.rCoreRot);
  const kappa = t ? sampleTable(t, 'kappa', rSafe)
    : omega * Math.sqrt(4 - 2 * (rSafe * omega) ** 2);
  const deltaOmega = omega - ctx.omegaPattern;
  const sinPitch = ctx.tanPitch / Math.hypot(1.0, ctx.tanPitch);
  const csEff = t ? 10 : 0.046; // km/s for the cold ISM, G0 used v_flat = 1.
  const machPerp = (rSafe * Math.abs(deltaOmega) * sinPitch) / csEff;
  const shockGate = (machPerp * machPerp) / (1.0 + machPerp * machPerp);
  const mNorm = Math.max(ctx.params.arms * 0.5, 1.0);
  const sgn = deltaOmega >= 0 ? 1.0 : -1.0;
  const dustPhaseRad = ctx.winding * sgn * (0.165 / mNorm) * shockGate;
  return {
    omega,
    kappa,
    deltaOmega,
    shockGate,
    dustPhaseRad,
    // Existing population clocks measure time in intervals of 20 Myr.
    driftPerUnitTime: -ctx.winding * deltaOmega * (t ? 20 / MYR_PER_KPC_PER_KMS : 1),
  };
}

/**
 * Buta (2017) / Kim et al. (2014) bar-swept dark disc cavity factor G_gap in [0.26, 1.0]
 * creating NGC 1365's characteristic low-surface-brightness spacers beside the bar shaft!
 */
export function evalBarSweptGap(ctx: GalaxyStructureContext, x: number, y: number): number {
  const barStr = Math.min(Math.max(ctx.params.bar, 0.0), 1.0) * ctx.wBar;
  if (barStr <= 1e-3) return 1.0;
  const r = Math.hypot(x, y);
  const bLen = Math.max(ctx.params.barLen, 0.25);
  const aX2 = ctx.rings?.x2 ?? 0.17 * bLen;
  if (r <= 1.15 * aX2 || r >= 1.15 * bLen) return 1.0;

  const cb = Math.cos(ctx.barAngleRad);
  const sb = Math.sin(ctx.barAngleRad);
  const yBar = -x * sb + y * cb;
  const sin2Theta = (yBar * yBar) / Math.max(r * r, 1e-6);
  const wRad =
    smoothstep01(1.18 * aX2, Math.max(0.38 * bLen, 1.18 * aX2 + 0.08 * bLen), r) * (1.0 - smoothstep01(0.82 * bLen, 1.12 * bLen, r));
  return 1.0 - 0.72 * barStr * wRad * Math.pow(sin2Theta, 0.85);
}

/** 3D integral-sign outer disc S-warp z_warp(R, phi) in scene units (van der Kruit & Searle / NGC 4013). */
// The mid-plane of the cold ISM is corrugated on kpc scales by tens to
// hundreds of pc (the Radcliffe Wave, which carries the gas and the young
// stars born in it together; HI corrugations in edge-on discs). Eight
// plane waves with stratified directions and log-uniform wavelengths
// within a factor of two of `kpc`, summing to an rms of `pcRms`.
// Continuous in both parameters and in position.
export interface Corrugation { amplitudePc: number; waves: number[] }
export function corrugation(seed: number, pcRms: number, kpc: number): Corrugation {
  const waves: number[] = [];
  for (let j = 0; j < 8; j++) {
    const angle = 2 * Math.PI * (j + randF32(seed, STREAM_PHOTO_DUST, j, 50)) / 8;
    const k = 2 * Math.PI / (kpc * 2 ** (randF32(seed, STREAM_PHOTO_DUST, j, 51) - .5));
    waves.push(k * Math.cos(angle), k * Math.sin(angle), 2 * Math.PI * randF32(seed, STREAM_PHOTO_DUST, j, 52));
  }
  return { amplitudePc: pcRms * Math.SQRT2 / Math.sqrt(8), waves };
}

/**
 * Height of the corrugated gas layer above the warped disc plane, in scene
 * units. The stiff inner disc (within 0.7-3 kpc) stays flat, so the nuclear
 * lane stays on the nucleus. Every gas and young component adds this to
 * evalDiscWarpZ (evalYoungMidplaneZ); old stellar discs do not.
 */
export function evalCorrugationZ(ctx: GalaxyStructureContext, x: number, y: number): number {
  const c = ctx.corrugation;
  if (!c?.amplitudePc) return 0;
  const kpc = ctx.units.kpcPerUnit, xk = x * kpc, yk = y * kpc;
  const fraction = Math.abs(xk) >= 3 || Math.abs(yk) >= 3 ? 1 : smoothstep01(.7, 3, Math.sqrt(xk * xk + yk * yk));
  if (!fraction) return 0;
  let sum = 0;
  for (let j = 0; j < c.waves.length; j += 3) sum += Math.sin(c.waves[j]! * xk + c.waves[j + 1]! * yk + c.waves[j + 2]!);
  return fraction * c.amplitudePc * sum / (1000 * kpc);
}

export const LOCAL_DISC_KPC = 1.1;

/** Mid-plane of the gas layer and of the stars it forms: the warp plus the corrugation. */
export function evalYoungMidplaneZ(ctx: GalaxyStructureContext, r: number, phi: number,
  x = r * Math.cos(phi), y = r * Math.sin(phi)): number {
  const background = evalDiscWarpZ(ctx, r, phi) + evalCorrugationZ(ctx, x, y);
  const strength = ctx.params.localBubble ?? 0;
  if (!(strength > 0)) return background;
  const k = ctx.units.kpcPerUnit;
  const dx = x * k - gasPriors.sunR, dy = y * k;
  if (Math.abs(dx) >= LOCAL_DISC_KPC || Math.abs(dy) >= LOCAL_DISC_KPC) return background;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d >= LOCAL_DISC_KPC) return background;
  // Edenhofer 2024, tools/milky-way/complexes.py --plane. Dust-weighted
  // height in pc on a 1.1 kpc disc, polynomial in Cartesian coordinates.
  // Blend over one cavity radius at the survey boundary. The evacuated
  // interior has no measured disc: there the plane is z = 0, from which the
  // Sun's own height is measured.
  const wall = gasPriors.bubbleRadius / 1000;
  const inner = smoothstep01(0, wall, d), w = Math.min(1, strength) * smoothstep01(0, wall, LOCAL_DISC_KPC - d);
  let z = 0, index = localPlane.length;
  for (let i = 9; i >= 0; i--) {
    let term = 0;
    for (let j = 9 - i; j >= 0; j--) term = term * (dy / LOCAL_DISC_KPC) + localPlane[--index]!;
    z = z * (dx / LOCAL_DISC_KPC) + term;
  }
  return background + w * (inner * z / (1000 * k) - background);
}

export function evalDiscWarpZ(ctx: GalaxyStructureContext, r: number, phi: number): number {
  const wStr = ctx.params.warpStrength ?? 0;
  // Garcia-Ruiz et al. 2002 (astro-ph/0207112), Briggs 1990.
  // Anchor the existing shared warp to the optical edge. Using the
  // old scene radius here bends the *inner* disc in high-spin systems.
  const start = ctx.warpStart ?? 1.25;
  if (wStr <= 1e-4 || r <= start) return 0;
  const dr = r - start;
  const amp = (wStr * (dr * dr)) / (1.0 + (ctx.warpLimit ?? 0.45) * dr * dr);
  return amp * Math.sin(phi - ctx.warpAngleRad);
}

/**
 * Azimuthal angle phi_arm(R) of spiral arm k at cylindrical radius R (with C-infinity smooth bar-to-arm join!).
 */
export function spiralArmAngleAtR(
  ctx: GalaxyStructureContext,
  armK: number,
  r: number,
  phaseShiftRad = 0,
): number {
  const av = ctx.arms[armK % ctx.arms.length]!;
  const r0 = barTipRadius(ctx);
  const u = Math.log(Math.max(r, .08 + ctx.wBar * (r0 - .08)) / r0);
  const pitch = Math.max(ctx.tanPitch * av.pitchMult, .075);
  const base = ctx.wBar ? barWindingCpu(Math.atan(pitch), Math.max(0,u), ctx.wBar) +
    Math.min(0,u) / pitch : u / pitch;
  const x = Math.log(Math.max(.12, r));
  const ramp = 1 - ctx.wBar + ctx.wBar * smoothstep01(r0, r0 + .55, r);
  // The local derivative of each packet changes cot(pitch). A short
  // second mode breaks the symmetry of the longer, sheared ridge.
  const t = ctx.params.stellarTimeMyr ?? 0;
  // Bound angular scatter relative to the inter-arm separation.
  const spacing = Math.min(1, 2 / Math.max(1, ctx.params.arms));
  const phase = spacing * smoothstep01(.9, 1.5, r) * av.wave * (.46 * Math.sin(5.3 * x + av.beat) +
    .18 * Math.sin(10.2 * x + 2.3 * av.wigglePhase - .017 * t));
  // Extra shear builds beyond the ansae. A quadratic onset leaves
  // position and tangent at launch unchanged and approaches a constant
  // increment in cot(pitch) in the outer disc.
  const d = Math.max(0, u - .075);
  const shear = smoothstep01(.55, .92, ctx.params.bar) * 2.35 * d * d / (.23 + d);
  const tip = barTipAngle(ctx, armK);
  // A one-sided tidal distortion changes the winding of opposing
  // streams in opposite directions. Use the radial distortion axis
  // of the disc and leave both the tip position and tangent intact.
  const lop = ctx.params.lopsidedM1 ?? 0;
  const drift = lop ? .85 * lop * Math.cos(tip - .6) * smoothstep01(0, .72, u) : 0;
  return tip + phaseShiftRad + ctx.winding *
    (base + shear + ramp * (av.phase + phase - .016 * t) + drift);

}

function spurCurve(ctx: GalaxyStructureContext, sp: SpurVariation) {
  const kin0 = sp.kinematics ?? evalSpiralKinematics(ctx, sp.r0);
  const dirSgn = Math.tanh(8 * kin0.deltaOmega / kin0.omega);
  // Differential shear q_shear = -d ln Omega / d ln R bends feather trailing downstream while keeping
  // pitch 30-55 deg steeper than the host arm (capped at 0.26 so feathers NEVER bend parallel into stripes!)
  const qShear = ctx.potential
    ? 2 - 0.5 * (kin0.kappa / kin0.omega) ** 2
    : (sp.r0 * sp.r0) / (sp.r0 * sp.r0 + ctx.rCoreRot * ctx.rCoreRot);
  const scaleL = sp.length / Math.max(sp.r0, 0.18);
  const invTanArm = 1.0 / Math.max(ctx.tanPitch, 0.12);
  const invTanLaunch = 1.0 / Math.max(sp.launchTanPitch, 0.35);
  return { dirSgn, scaleL, invTanLaunch, qShear, invTanArm, dust: kin0.dustPhaseRad };
}

// The ridge search only needs azimuth. Skip the Cartesian frame and tangent.
function spurPolar(ctx: GalaxyStructureContext, sp: SpurVariation, curve: ReturnType<typeof spurCurve>,
  s: number, extraPhaseRad: number) {
  const { dirSgn, scaleL, invTanLaunch, qShear, invTanArm } = curve;
  const r = Math.max(0.12, sp.r0 + dirSgn * s * sp.length);
  const phiBase = (sp.launch ?? spiralArmAngleAtR(ctx, sp.armIdx, sp.r0)) + curve.dust + extraPhaseRad;

  const meander = (0.022 * Math.sin(4.4 * s + sp.meanderPhase) * s) / Math.max(r, 0.25);
  const phi =
    phiBase +
    ctx.winding * dirSgn * scaleL * (s * invTanLaunch + 0.26 * sp.shearFactor * qShear * s * s * invTanArm) +
    meander;

  return { r, phi };
}

/**
 * Evaluate exact 3D curved position & local tangent of sheared Kim & Ostriker feather `spurIdx` at `s in [0, 1]`.
 */
export function evalSpurPoint(
  ctx: GalaxyStructureContext,
  spurIdx: number,
  sFrac: number,
  extraPhaseRad = 0,
): { r: number; phi: number; x: number; y: number; tangentAngle: number } {
  const sp = ctx.spurs[spurIdx % Math.max(1, ctx.spurs.length)]!;
  const s = Math.min(Math.max(sFrac, 0.0), 1.0);
  const curve = spurCurve(ctx, sp);
  const { dirSgn, scaleL, invTanLaunch, qShear, invTanArm } = curve;
  const { r, phi } = spurPolar(ctx, sp, curve, s, extraPhaseRad);
  const drDs = dirSgn * sp.length;
  const dphiDs =
    ctx.winding * dirSgn * scaleL * (invTanLaunch + 0.52 * sp.shearFactor * qShear * s * invTanArm) +
    (0.022 * (4.4 * Math.cos(4.4 * s + sp.meanderPhase) * s + Math.sin(4.4 * s + sp.meanderPhase))) /
      Math.max(r, 0.25);
  const tx = drDs * Math.cos(phi) - r * dphiDs * Math.sin(phi);
  const ty = drDs * Math.sin(phi) + r * dphiDs * Math.cos(phi);
  const tangentAngle = Math.atan2(ty, tx);
  return { r, phi, x: r * Math.cos(phi), y: r * Math.sin(phi), tangentAngle };
}

/** Evaluate Swing-Amplified flocculent fleece response in [0, 1] at `(r, phi)` (NGC 4414). */
export function evalFlocculentResponse(
  ctx: GalaxyStructureContext,
  r: number,
  phi: number,
  radialEdgeShift = 0.0,
): { fleece: number; tangentAngle: number } {
  const chi = ctx.winding;
  if (ctx.flocWavelets.length === 0 || r < 0.14 || r > 3.85) {
    return { fleece: 0, tangentAngle: phi + chi * (Math.PI * 0.5 - Math.atan(ctx.tanPitch)) };
  }
  let best = 0;
  let bestPitch = ctx.tanPitch;
  for (let i = 0; i < ctx.flocWavelets.length; i++) {
    const w = ctx.flocWavelets[i]!;
    if (Math.abs(r - w.r0) > w.sigR * 3.8) continue;
    let dPhi = ((phi - w.phi0) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    if (Math.abs(dPhi) > w.dPhiHalf * 2.6) continue;
    const rSpine = w.r0 * Math.exp(chi * dPhi * w.tanPitchLocal) + radialEdgeShift;
    const dr = (r - rSpine) / w.sigR;
    const da = dPhi / w.dPhiHalf;
    const val = w.amp * Math.exp(-0.5 * (dr * dr + da * da));
    if (val > best) {
      best = val;
      bestPitch = w.tanPitchLocal;
    }
  }
  return {
    fleece: Math.min(best, 1.0),
    tangentAngle: phi + chi * (Math.PI * 0.5 - Math.atan(bestPitch)),
  };
}

/**
 * Broad symmetric old-stellar NIR potential density wave (Pour-Imani et al. 2016: >1 Gyr backbone).
 */
export function evalSpiralPotentialResponse(
  ctx: GalaxyStructureContext,
  r: number,
  phi: number,
  residuals?: readonly number[],
): number {
  if (ctx.armsEff <= 0 || ctx.params.armStrength <= 1e-3) return 0;
  const rInnerCut = 0.20 + ctx.wBar * (Math.max(ctx.params.barLen, 0.25) * 0.90 - 0.20);
  const rFull = 0.44 + ctx.wBar * (barTipRadius(ctx) + 0.14 - 0.44);
  const innerGate = smoothstep01(rInnerCut, rFull, r);
  if (innerGate <= 1e-3) return 0;

  const m = Math.min(ctx.params.arms, ctx.armsEff);
  const radialFlare = Math.pow(Math.min(Math.max(r, 0.35), 3.0), 0.38);
  const sigPhiOld = Math.max(((0.30 + 0.46 * ctx.params.armWidth) * radialFlare) / Math.max(m * 0.5, 1), 0.09);
  let best = 0;
  for (let k = 0; k < m; k++) {
    const av = ctx.arms[k]!;
    const dPhi = residuals?.[k] ?? (((phi - spiralArmAngleAtR(ctx, k, r)) %
      (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
    const outerGate = Math.exp(-Math.max(r - av.rMax, 0) * 1.25);
    const segMod = 1.0 + 0.24 * Math.sin(2.8 * Math.log(Math.max(r, 0.2)) + av.wigglePhase);
    const resp = av.amp * segMod * outerGate * Math.exp(-0.5 * (dPhi / sigPhiOld) ** 2);
    if (resp > best) best = resp;
  }
  for (let b = 0; b < ctx.armBranches.length; b++) {
    const br = ctx.armBranches[b]!;
    if (r <= br.rFork || r > br.rMax + 0.45) continue;
    const phiBr = evalArmBranchAngleAtR(ctx, br, r, 0.0);
    const dPhi = ((phi - phiBr) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    const forkEnv = smoothstep01(br.rFork, br.rFork + 0.25, r) * Math.exp(-Math.max(r - br.rMax, 0) * 1.6);
    const resp = br.amp * forkEnv * Math.exp(-0.5 * (dPhi / (sigPhiOld * 0.85)) ** 2);
    if (resp > best) best = resp;
  }
  return Math.min(best, 1.15) * innerGate * (1.0 - 0.72 * ctx.wFlocc);
}

/**
 * Evaluate spiral arm ridge response in [0, 1] and tangent direction at (R, phi).
 */
export function evalSpiralResponse(
  ctx: GalaxyStructureContext,
  r: number,
  phi: number,
  phaseOffsetRad = 0,
  residuals?: number[],
): { ridge: number; spurRidge: number; nearestArm: number; tangentAngle: number } {
  if (residuals) residuals.length = 0;
  const chi = ctx.winding;
  if (ctx.armsEff <= 0 || ctx.params.armStrength <= 1e-3) {
    return { ridge: 0, spurRidge: 0, nearestArm: 0, tangentAngle: phi + chi * Math.PI * 0.5 };
  }
  const { innerGate, sigPhi } = armEnvelope(ctx, r);
  if (innerGate <= 1e-3) {
    return { ridge: 0, spurRidge: 0, nearestArm: 0, tangentAngle: phi + chi * Math.PI * 0.5 };
  }
  const m = Math.min(ctx.params.arms, ctx.armsEff);

  let bestRidge = 0;
  let bestArm = 0;
  for (let k = 0; k < m; k++) {
    const av = ctx.arms[k]!;
    const phiArm = spiralArmAngleAtR(ctx, k, r, phaseOffsetRad);
    let dPhi = ((phi - phiArm) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    if (residuals) residuals[k] = dPhi;
    // Asymmetric density-wave shock profile: steeper on inner concave upstream side (chi * dPhi > 0)
    if (dPhi * chi > 0) dPhi *= 1.42;
    const outerGate = Math.exp(-Math.max(r - av.rMax, 0) * 1.4);
    const segMod = 1 + (.23 + .43 * smoothstep01(.95, 1.6, r)) * Math.sin(4.6 * Math.log(Math.max(r, .18)) + av.beat);
    const resp = av.amp * segMod * outerGate * Math.exp(-0.5 * (dPhi / sigPhi) ** 2);
    if (resp > bestRidge) {
      bestRidge = resp;
      bestArm = k;
    }
  }
  for (let b = 0; b < ctx.armBranches.length; b++) {
    const br = ctx.armBranches[b]!;
    if (r <= br.rFork || r > br.rMax + 0.38) continue;
    const phiBr = evalArmBranchAngleAtR(ctx, br, r, phaseOffsetRad);
    let dPhi = ((phi - phiBr) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    if (dPhi * chi > 0) dPhi *= 1.35;
    const forkEnv = smoothstep01(br.rFork, br.rFork + 0.22, r) * Math.exp(-Math.max(r - br.rMax, 0) * 1.7);
    const resp = br.amp * forkEnv * Math.exp(-0.5 * (dPhi / (sigPhi * 0.78)) ** 2);
    if (resp > bestRidge) {
      bestRidge = resp;
      bestArm = br.parentArmIdx;
    }
  }

  const spurBest = spurResponse(ctx, r, phi, phaseOffsetRad, sigPhi);

  // Blend in Swing-Amplified flocculent fleece smoothly as flocc -> 1 (NGC 4414!)
  let grandScale = 1.0;
  let floccAdd = 0.0;
  let floccTan = 0.0;
  if (ctx.wFlocc > 1e-3) {
    grandScale = 1.0 - 0.80 * ctx.wFlocc;
    const fl = evalFlocculentResponse(ctx, r, phi, phaseOffsetRad * -0.18 * chi);
    floccAdd = ctx.wFlocc * fl.fleece;
    floccTan = fl.tangentAngle;
  }

  let pitchLocal = Math.atan(ctx.tanPitch * (ctx.arms[bestArm]?.pitchMult ?? 1));
  if (ctx.wBar > 1e-3) {
    const r0 = barTipRadius(ctx);
    const u = Math.min(Math.max(Math.log(Math.max(r, r0) / r0), 0.0), 0.5);
    const pBar = (1.0 - 0.5 * ctx.wBar) * pitchLocal + ctx.wBar * pitchLocal * u;
    pitchLocal = pBar;
  }
  const grandTan = phi + chi * (Math.PI * 0.5 - pitchLocal);
  const tangentAngle = grandTan + ctx.wFlocc * (floccTan - grandTan);

  return {
    ridge: Math.min(bestRidge * grandScale + floccAdd, 1.0) * innerGate,
    spurRidge: spurBest * grandScale * innerGate,
    nearestArm: bestArm,
    tangentAngle,
  };
}

/**
 * TNG50 radial/vertical stellar population gradients + smooth C1 inside-out kinetic-AGN quenching
 * + continuous `knots` star-formation modulation (ZERO 0.14 or 0.50 step cliffs!).
 * Returns `[log10_age_yr, log10_Z_solar, sf_active_gate]`.
 */
export function evalTngStellarPopulation(
  ctx: GalaxyStructureContext,
  r: number,
  zAbs: number,
  armBoost: number,
  jitterU: number,
): [number, number, number] {
  const p = ctx.params;
  const qRad = p.quenchRadius ?? 0;
  // Smooth C1 inside-out quenching activation (quenchGate === 1.0 at qRad = 0, zero jump at qRad = 0 -> 0.05!)
  const qAct = smoothstep01(0.0, 0.22, qRad);
  const rawSig = 1.0 / (1.0 + Math.exp(-(r - qRad) / 0.18));
  const quenchGate = 1.0 - qAct * (1.0 - rawSig);

  // Continuous zBase & vertical thick-disc metal-poor drop (zero bulge > 0.7 or thick = 0.06 cliff!)
  const zBase = 0.08 + 0.04 * smoothstep01(0.45, 0.85, p.bulge);
  const hThick = Math.max(p.thick, 0.02);
  const logZ = Math.min(
    Math.max(zBase - 0.11 * r - 0.65 * Math.min(zAbs / hThick, 1.2) + (jitterU - 0.5) * 0.16, -1.45),
    0.24,
  );

  // Inside-out disc age gradient + smooth continuous `knots` * `armBoost` rejuvenation + smooth quench blend
  const thickFrac = Math.min(zAbs / Math.max(hThick * 1.15, 0.025), 1.0);
  const baseAge = 9.51 - 0.105 * Math.min(r, 3.2) + 0.42 * thickFrac + (jitterU - 0.5) * 0.26;
  const knotsCont = Math.min(Math.max(p.knots, 0.0), 1.2);
  const sfArm = Math.pow(Math.min(Math.max(armBoost, 0.0), 1.0), 0.72) * Math.pow(knotsCont, 0.65);
  const activeAge = baseAge - sfArm * (.76 + 0.40 * (1.0 - jitterU));
  const quenchedAge = Math.max(baseAge, 9.86 + 0.22 * (1.0 - quenchGate));
  const logAge = quenchedAge * (1.0 - quenchGate) + activeAge * quenchGate;

  return [Math.min(Math.max(logAge, 6.2), 10.12), logZ, quenchGate];
}

export function barDustSpine(ctx: GalaxyStructureContext, armSign: number, sFrac: number, bLen: number): [number, number] {
    const chi = ctx.winding;
    const aX2 = ctx.rings?.x2 ?? 0.17 * bLen;
    const lx = armSign * bLen * (0.035 + 0.965 * sFrac);
    const leadInner =
      -chi *
      armSign *
      (aX2 * Math.pow(Math.max(1.0 - sFrac, 0.0), 2.15) +
        0.115 * bLen * sFrac * (1.0 - 0.34 * sFrac));
    const tipBlend = Math.pow(Math.min(Math.max((sFrac - 0.66) / 0.34, 0.0), 1.0), 2.1);
    const tipTarget = chi * armSign * (barHook(sFrac) + 0.082) * bLen;
    return [lx, leadInner * (1.0 - tipBlend) + tipTarget * tipBlend];
}

function armEnvelope(ctx: GalaxyStructureContext, r: number) {
  const rInnerCut = 0.16 + ctx.wBar * (Math.max(ctx.params.barLen, 0.25) * 0.90 - 0.16);
  const rFull = 0.38 + ctx.wBar * (barTipRadius(ctx) + 0.14 - 0.38);
  const innerGate = smoothstep01(rInnerCut, rFull, r);
  const m = Math.min(ctx.params.arms, ctx.armsEff);
  // Radial arm-width flaring (sigma_arm ~ r^0.45) so arms broaden naturally into outer disc instead of constant-width tubes!
  const radialFlare = Math.pow(Math.min(Math.max(r, 0.32), 3.1), 0.45);
  const sigPhi = Math.max(((0.15 + 0.42 * ctx.params.armWidth) * radialFlare) / Math.max(m * 0.5, 1), 0.045);

  return { innerGate, sigPhi };
}

function spurWeight(delta: number, width: number, amplitude: number) {
  const d = (delta % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
  return amplitude * Math.exp(-.5 * (d / (width * .52)) ** 2);
}

function spurResponse(ctx: GalaxyStructureContext, r: number, phi: number, phaseOffsetRad: number,
  sigPhi: number, cache?: { phi: number; env: number }[]) {
  let spurBest = 0;
  for (let s = 0; s < ctx.spurs.length; s++) {
    const sp = ctx.spurs[s]!;
    const dr = Math.abs(r - sp.r0);
    if (r <= sp.r0 || dr >= sp.length) continue;
    const u = Math.min(Math.max((r - sp.r0) / Math.max(sp.length, 0.1), 0.0), 1.0);
    const pt = spurPolar(ctx, sp, sp.curve ?? spurCurve(ctx, sp), u, phaseOffsetRad);
    const env = sp.amp * Math.sin(u * Math.PI);
    if (cache) {
      cache.push({ phi: pt.phi, env });
      continue;
    }
    const resp = spurWeight(phi - pt.phi, sigPhi, env);
    if (resp > spurBest) spurBest = resp;
  }

  return spurBest;
}

// A ring evaluates the same upstream feathers at 128 phases. Cache
// the launch geometry once and avoid reevaluating unrelated arm light.
export function ringSpurData(ctx: GalaxyStructureContext, r: number, phase: number) {
  const { innerGate, sigPhi } = armEnvelope(ctx, r);
  if (!ctx.armsEff || ctx.params.armStrength <= 1e-3 || innerGate <= 1e-3) return { cache: [], sigPhi, grand: 0, innerGate };
  const grand = ctx.wFlocc > 1e-3 ? 1 - .8 * ctx.wFlocc : 1;
  const cache: { phi: number; env: number }[] = [];
  spurResponse(ctx, r, 0, phase, sigPhi, cache);
  return { cache, sigPhi, grand, innerGate };
}

export function ringSpurs(ctx: GalaxyStructureContext, r: number, phase: number) {
  const { cache, sigPhi, grand, innerGate } = ringSpurData(ctx, r, phase);
  return (phi: number) => {
    let best = 0;
    for (const pt of cache) {
      best = Math.max(best, spurWeight(phi - pt.phi, sigPhi, pt.env));
    }
    return best * grand * innerGate;
  };
}
