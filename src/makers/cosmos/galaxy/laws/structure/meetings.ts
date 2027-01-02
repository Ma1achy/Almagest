import * as det from '../../../../../core/math/det';
import { failed, succeeded, type Result } from '../../../../../core/result';
import { starSeed, type StarPlace } from '../../../../../universe/address';
import { YEAR_S, seconds, type Moment } from '../../../../../universe/time/clock';
import { newMapSample, type DeformationMap, type MapSample } from '../../scene/deformation';
import { buildGalaxyScene, groupMembers, type GalaxyScene } from '../../scene/galaxy-spec';
import { galaxyScale } from '../../scene/units';
import { GROUP_LAST_MYR, groupCores, groupFlow, groupPaths } from '../../sim/group';
import { MERGER_TIME_UNIT_MYR } from '../../sim/merger/dynamics/collisions';
import { MERGER_DEFAULT_STAGE, mergerStage } from '../../sim/merger/settings';
import type { ProceduralGalaxyParams } from '../../types';
import type { GalaxyLawsError, Kiloparsecs, Megayears, SolarMasses, Vec3KmS, Vec3Kpc } from '../types';

export interface MeetingStarAddress {
  readonly galaxyAddress: string;
  readonly progenitorIndex: number;
  readonly starPlace: StarPlace;
  readonly canonicalPositionScene: readonly [number, number, number];
  readonly isHotSpheroid?: boolean;
}

export interface CarriedMeetingStar {
  readonly address: string;
  readonly progenitorIndex: number;
  readonly starPlace: StarPlace;
  readonly seed: number;
  readonly positionKpc: Vec3Kpc;
  readonly velocityKmS: Vec3KmS;
  readonly stretch: number;
  readonly unbound: boolean;
  readonly relaxedShare: number;
}

export interface CarriedMeetingMatter {
  readonly gasColumnMsunPc2: number;
  readonly molecularShare: number;
  readonly dustColumnMsunPc2: number;
  readonly stellarColumnMsunPc2: number;
  readonly stretch: number;
  readonly relaxedShare: number;
  readonly starburstFactor: number;
  readonly canonicalOriginKpc: Vec3Kpc;
}

export interface MeetingParcelGrid {
  readonly cellKpc: Kiloparsecs;
  readonly cells: ReadonlyMap<string, {
    weight: number;
    originSumX: number;
    originSumY: number;
    originSumZ: number;
    gasMassMsun: number;
    dustMassMsun: number;
    stellarMassMsun: number;
    stretchSum: number;
    relaxSum: number;
  }>;
  readonly totalGasMsun: SolarMasses;
  readonly totalDustMsun: SolarMasses;
  readonly totalStarsMsun: SolarMasses;
}

export interface MeetingContext {
  readonly galaxyAddress: string;
  readonly galaxySeed: number;
  readonly baseParams: ProceduralGalaxyParams;
  readonly referenceMoment: Moment;
  readonly baseTimeMyr: Megayears;
  readonly kpcPerSceneUnit: Kiloparsecs;
}

const MYR_IN_SECONDS = 1e6 * YEAR_S;

export function meetingElapsedMyr(referenceMoment: Moment, moment: Moment, baseTimeMyr: Megayears): Megayears {
  const deltaSeconds = seconds(moment - referenceMoment);
  return baseTimeMyr + deltaSeconds / MYR_IN_SECONDS;
}

export function sceneAtMyr(context: MeetingContext, elapsedMyr: Megayears): GalaxyScene {
  const p = context.baseParams;
  if ((p.groupMembers ?? 0) >= 3) {
    const clamped = Math.max(0, Math.min(GROUP_LAST_MYR, elapsedMyr));
    return buildGalaxyScene({ ...p, groupTimeMyr: clamped });
  }
  if (p.mergerActive) {
    const baseStage = p.mStage ?? MERGER_DEFAULT_STAGE;
    const stageShift = (elapsedMyr - context.baseTimeMyr) / MERGER_TIME_UNIT_MYR;
    return buildGalaxyScene({ ...p, mStage: mergerStage(baseStage + stageShift) });
  }
  return buildGalaxyScene(p);
}

export function mapPositionKpc(
  map: DeformationMap | null,
  kpcPerUnit: number,
  canonicalScene: readonly [number, number, number],
  isHot: boolean,
  role: 'star' | 'gas',
  seed: number,
  sample: MapSample,
  mode: 'position' | 'flow' = 'position',
): Vec3Kpc {
  sample.stretch = 1;
  sample.unbound = false;
  sample.relax = 0;
  if (!map) {
    return [
      canonicalScene[0] * kpcPerUnit,
      canonicalScene[1] * kpcPerUnit,
      canonicalScene[2] * kpcPerUnit,
    ];
  }
  map.map(canonicalScene[0], canonicalScene[1], canonicalScene[2], isHot, sample, mode === 'position', role, seed);
  return [
    sample.x[0] * kpcPerUnit,
    sample.x[1] * kpcPerUnit,
    sample.x[2] * kpcPerUnit,
  ];
}

export function openMeetingContext(
  galaxyAddress: string,
  galaxySeedValue: number,
  params: ProceduralGalaxyParams,
  referenceMoment: Moment = 0n,
): MeetingContext {
  const baseTimeMyr = (params.groupMembers ?? 0) >= 3
    ? (params.groupTimeMyr ?? 600)
    : params.mergerActive
      ? (params.mStage ?? MERGER_DEFAULT_STAGE) * MERGER_TIME_UNIT_MYR
      : 0;
  return {
    galaxyAddress,
    galaxySeed: galaxySeedValue,
    baseParams: params,
    referenceMoment,
    baseTimeMyr,
    kpcPerSceneUnit: galaxyScale(params),
  };
}

export function meetingStarAddressKey(galaxyAddress: string, progenitorIndex: number, place: StarPlace): string {
  return `${galaxyAddress}/progenitor/${progenitorIndex}/star/${place[0]}/${place[1]}/${place[2]}/${place[3]}/${place[4]}`;
}

export function starAtMeetingMoment(
  context: MeetingContext,
  target: MeetingStarAddress,
  moment: Moment,
): Result<CarriedMeetingStar, GalaxyLawsError> {
  const elapsedMyr = meetingElapsedMyr(context.referenceMoment, moment, context.baseTimeMyr);
  const scene = sceneAtMyr(context, elapsedMyr);
  const placed = scene.galaxies[target.progenitorIndex];
  if (!placed) {
    return failed({
      kind: 'not-found',
      address: meetingStarAddressKey(target.galaxyAddress, target.progenitorIndex, target.starPlace),
      reason: `Progenitor ${target.progenitorIndex} does not exist in scene of ${scene.galaxies.length}`,
    });
  }
  const progenitorSeed = (context.galaxySeed ^ Math.imul(target.progenitorIndex + 1, 0x9e3779b1)) >>> 0;
  const persistentSeed = starSeed(progenitorSeed, target.starPlace);
  const isHot = Boolean(target.isHotSpheroid);
  const sample = newMapSample();
  const posNow = mapPositionKpc(placed.map, context.kpcPerSceneUnit, target.canonicalPositionScene, isHot, 'star', persistentSeed, sample, 'flow');
  const stretch = sample.stretch;
  const unbound = sample.unbound;
  const relaxedShare = sample.relax ?? 0;

  const dtMyr = 0.5;
  const sceneAhead = sceneAtMyr(context, elapsedMyr + dtMyr);
  const placedAhead = sceneAhead.galaxies[target.progenitorIndex] ?? placed;
  const sampleAhead = newMapSample();
  const posAhead = mapPositionKpc(placedAhead.map, context.kpcPerSceneUnit, target.canonicalPositionScene, isHot, 'star', persistentSeed, sampleAhead);
  // source: 1 kpc / Myr = 977.79222 km/s (from 3.08567758e16 km / 3.15576e13 s)
  const kmsPerKpcPerMyr = 977.79222168;
  const velocityKmS: Vec3KmS = [
    ((posAhead[0] - posNow[0]) / dtMyr) * kmsPerKpcPerMyr,
    ((posAhead[1] - posNow[1]) / dtMyr) * kmsPerKpcPerMyr,
    ((posAhead[2] - posNow[2]) / dtMyr) * kmsPerKpcPerMyr,
  ];

  return succeeded({
    address: meetingStarAddressKey(target.galaxyAddress, target.progenitorIndex, target.starPlace),
    progenitorIndex: target.progenitorIndex,
    starPlace: target.starPlace,
    seed: persistentSeed,
    positionKpc: posNow,
    velocityKmS,
    stretch,
    unbound,
    relaxedShare,
  });
}

export function groupSpreadSummary(
  params: ProceduralGalaxyParams,
  timesMyr: readonly Megayears[],
): {
  readonly maxCoreSeparationKpc: readonly Kiloparsecs[];
  readonly maxDisc90RadiusKpc: readonly Kiloparsecs[];
} {
  const members = groupMembers(params);
  const paths = groupPaths(members, params.seed);
  const kpcPerSim = galaxyScale(params) / ((paths.frames[0]!.rd / 0.92) / 0.55);
  const coreSpreads: number[] = [];
  const disc90s: number[] = [];
  for (const myr of timesMyr) {
    const t = Math.max(0, Math.min(GROUP_LAST_MYR, myr)) / MERGER_TIME_UNIT_MYR;
    const cores = groupCores(paths, t);
    let maxPair = 0;
    for (let i = 0; i < cores.length; i++) {
      for (let j = 0; j < i; j++) {
        const d = det.hypot(
          cores[i]![0] - cores[j]![0],
          cores[i]![1] - cores[j]![1],
          cores[i]![2] - cores[j]![2],
        ) * kpcPerSim;
        if (d > maxPair) maxPair = d;
      }
    }
    coreSpreads.push(maxPair);

    let worstDisc = 0;
    for (let m = 0; m < members.length; m++) {
      const flow = groupFlow(paths, m, t);
      if (!flow) continue;
      const radii: number[] = [];
      for (let ir = 0; ir < flow.nR; ir++) {
        for (let ip = 0; ip < flow.nPhi; ip++) {
          const q = ir * flow.nPhi + ip;
          radii.push(flow.stretch[q]! * flow.refR[ir]! * kpcPerSim);
        }
      }
      radii.sort((a, b) => a - b);
      const r90 = radii[Math.floor(0.9 * (radii.length - 1))] ?? 0;
      if (r90 > worstDisc) worstDisc = r90;
    }
    disc90s.push(worstDisc);
  }
  return { maxCoreSeparationKpc: coreSpreads, maxDisc90RadiusKpc: disc90s };
}
