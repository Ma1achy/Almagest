import * as det from '../../../../core/math/det';
import type { HiiPopulation } from '../scene/regions/hii-clusters';
import type { ClusterUnresolvedSource } from './stars/cluster-king';
import type { RemnantPopulation } from '../physics/remnant/population';
import type { AnalyticDiscGas } from '../physics/gas/field';
import { type UnevenTable } from '../physics/gas/flow/uneven';
import type { GalaxyPotential } from '../physics/potential';
import { TIERS } from '../quality-tiers';
import { risingRamp as smoothstep01 } from '../../../../core/math/smooth';
import type { ProceduralGalaxyParams, QualityTierId } from '../types';
import { barTipRadius } from './disc/bar';
import { spiralArmAngleAtR } from './disc/arms';
import { evalSpiralKinematics } from './disc/kinematics';
import { evalArmBranchAngleAtR } from './disc/features';
import { type Corrugation } from './disc/warp';
import { spurCurve } from './disc/spurs';

export interface ArmVariation {
  pitchMult: number;
  bent?: Float64Array;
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

export interface ClusterNebulaAnchor {
  x: number;
  y: number;
  z: number;
  radius: number;
  lum1e6Lsun: number;
  logAge: number;
  logZ: number;
  kind: 0 | 1 | 2;
  macroRootSlot?: number;
}

export { smoothstep01 };
export * from './disc/bar';
export * from './disc/arms';
export { evalSpiralKinematics } from './disc/kinematics';

export interface GalaxyStructureContext {
  placedPopulations?: boolean;
  gasFree?: boolean;
  uneven?: UnevenTable | null;
  readonly useDustColumn: boolean;
  gas: AnalyticDiscGas | null;
  stellarAllocation?: { diffuse: number; hii: number; ob: number; gc: number; agn: number };
  readonly equilibriumGas: boolean;
  readonly warpStart?: number;
  readonly warpLimit?: number;
  readonly warpSide?: number;
  readonly warpWind?: number;
  readonly units: { kpcPerUnit: number; m200Solar: number };
  readonly potential: GalaxyPotential | null;
  readonly rings: { x2: number; inner: number; outer: number } | null;
  params: ProceduralGalaxyParams;
  armsEff: number;
  winding: 1 | -1;
  // source: OURS, the way round in which chance turns; -1 draws the mirror image of a design whose winding, bar and warp are turned over
  hand: 1 | -1;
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
  hii?: HiiPopulation;
  remnants?: RemnantPopulation;
  corrugation: Corrugation;
  anchors: ClusterNebulaAnchor[];
  clusters?: ClusterUnresolvedSource[];
  young?: Float32Array;
  youngStars?: Float32Array;
  youngStand?: Float32Array;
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

/**
 * Buta (2017) / Kim et al. (2014) bar-swept dark disc cavity factor G_gap in [0.26, 1.0]
 * creating NGC 1365's characteristic low-surface-brightness spacers beside the bar shaft!
 */
export function evalBarSweptGap(ctx: GalaxyStructureContext, x: number, y: number): number {
  const barStr = Math.min(Math.max(ctx.params.bar, 0.0), 1.0) * ctx.wBar;
  if (barStr <= 1e-3) return 1.0;
  const r = det.hypot(x, y);
  const bLen = Math.max(ctx.params.barLen, 0.25);
  const aX2 = ctx.rings?.x2 ?? 0.17 * bLen;
  if (r <= 1.15 * aX2 || r >= 1.15 * bLen) return 1.0;

  const cb = det.cos(ctx.barAngleRad);
  const sb = det.sin(ctx.barAngleRad);
  const yBar = -x * sb + y * cb;
  const sin2Theta = (yBar * yBar) / Math.max(r * r, 1e-6);
  const wRad =
    smoothstep01(1.18 * aX2, Math.max(0.38 * bLen, 1.18 * aX2 + 0.08 * bLen), r) * (1.0 - smoothstep01(0.82 * bLen, 1.12 * bLen, r));
  return 1.0 - 0.72 * barStr * wRad * det.pow(sin2Theta, 0.85);
}

// source: Pour-Imani et al. 2016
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
  const radialFlare = det.pow(Math.min(Math.max(r, 0.35), 3.0), 0.38);
  const sigPhiOld = Math.max(((0.30 + 0.46 * ctx.params.armWidth) * radialFlare) / Math.max(m * 0.5, 1), 0.09);
  let best = 0;
  for (let k = 0; k < m; k++) {
    const av = ctx.arms[k]!;
    const dPhi = residuals?.[k] ?? (((phi - spiralArmAngleAtR(ctx, k, r)) %
      (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
    const outerGate = det.exp(-Math.max(r - av.rMax, 0) * 1.25);
    const segMod = 1.0 + 0.24 * det.sin(2.8 * det.log(Math.max(r, 0.2)) + av.wigglePhase);
    const resp = av.amp * segMod * outerGate * det.exp(-0.5 * det.whole((dPhi / sigPhiOld), 2));
    if (resp > best) best = resp;
  }
  for (let b = 0; b < ctx.armBranches.length; b++) {
    const br = ctx.armBranches[b]!;
    if (r <= br.rFork || r > br.rMax + 0.45) continue;
    const phiBr = evalArmBranchAngleAtR(ctx, br, r, 0.0);
    const dPhi = ((phi - phiBr) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    const forkEnv = smoothstep01(br.rFork, br.rFork + 0.25, r) * det.exp(-Math.max(r - br.rMax, 0) * 1.6);
    const resp = br.amp * forkEnv * det.exp(-0.5 * det.whole((dPhi / (sigPhiOld * 0.85)), 2));
    if (resp > best) best = resp;
  }
  return Math.min(best, 1.15) * innerGate * (1.0 - 0.72 * ctx.wFlocc);
}
