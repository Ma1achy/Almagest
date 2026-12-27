import { failed, succeeded, type Result } from '../../../core/result';
import { starSeed, type StarPlace } from '../../../universe/address';
import { YEAR_S, seconds, type Moment } from '../../../universe/time/clock';
import { newMapSample, type DeformationMap, type MapSample } from '../scene/deformation';
import { buildGalaxyScene, groupMembers, type GalaxyScene } from '../scene/galaxy-spec';
import { galaxyScale } from '../scene/units';
import { GROUP_LAST_MYR, groupCores, groupFlow, groupPaths } from '../sim/group';
import { MERGER_TIME_UNIT_MYR } from '../sim/merger/sim';
import { buildGalaxyStructureContext, evalDiscWarpZ, type GalaxyStructureContext } from '../subsystems/galaxy-field';
import type { ProceduralGalaxyParams } from '../types';
import { atomicColumn, molecularColumn } from '../physics/gas/profiles';
import { dustToGas, oh12 } from '../physics/gas/light/metallicity';
import type { GalaxyLawsError, Kiloparsecs, Megayears, SolarMasses, Vec3KmS, Vec3Kpc } from './types';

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

function sceneAtMyr(context: MeetingContext, elapsedMyr: Megayears): GalaxyScene {
  const p = context.baseParams;
  if ((p.groupMembers ?? 0) >= 3) {
    const clamped = Math.max(0, Math.min(GROUP_LAST_MYR, elapsedMyr));
    return buildGalaxyScene({ ...p, groupTimeMyr: clamped });
  }
  if (p.mergerActive) {
    const baseStage = p.mStage ?? 2.4;
    const stageShift = (elapsedMyr - context.baseTimeMyr) / MERGER_TIME_UNIT_MYR;
    return buildGalaxyScene({ ...p, mStage: Math.max(-2.5, Math.min(16, baseStage + stageShift)) });
  }
  return buildGalaxyScene(p);
}

function mapPositionKpc(
  map: DeformationMap | null,
  kpcPerUnit: number,
  canonicalScene: readonly [number, number, number],
  isHot: boolean,
  role: 'star' | 'gas',
  seed: number,
  sample: MapSample,
): Vec3Kpc {
  if (!map) {
    return [
      canonicalScene[0] * kpcPerUnit,
      canonicalScene[1] * kpcPerUnit,
      canonicalScene[2] * kpcPerUnit,
    ];
  }
  sample.relax = 0;
  map.map(canonicalScene[0], canonicalScene[1], canonicalScene[2], isHot, sample, true, role, seed);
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
      ? (params.mStage ?? 2.4) * MERGER_TIME_UNIT_MYR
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
  const posNow = mapPositionKpc(placed.map, context.kpcPerSceneUnit, target.canonicalPositionScene, isHot, 'star', persistentSeed, sample);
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

function parcelCellKey(ix: number, iy: number, iz: number): string {
  return `${ix}/${iy}/${iz}`;
}

export function buildMeetingParcelGrid(
  context: MeetingContext,
  moment: Moment,
  cellKpc: Kiloparsecs = 0.8,
): MeetingParcelGrid {
  const elapsedMyr = meetingElapsedMyr(context.referenceMoment, moment, context.baseTimeMyr);
  const scene = sceneAtMyr(context, elapsedMyr);
  const cells = new Map<string, {
    weight: number;
    originSumX: number;
    originSumY: number;
    originSumZ: number;
    gasMassMsun: number;
    dustMassMsun: number;
    stellarMassMsun: number;
    stretchSum: number;
    relaxSum: number;
  }>();

  let totalGasMsun = 0;
  let totalDustMsun = 0;
  let totalStarsMsun = 0;
  const sample = newMapSample();
  const nR = 36;
  const nPhi = 72;

  for (let gi = 0; gi < scene.galaxies.length; gi++) {
    const placed = scene.galaxies[gi]!;
    const ctx: GalaxyStructureContext = buildGalaxyStructureContext(placed.spec.params, true);
    const profiles = ctx.gas?.tables.profiles;
    const progenitorKpc = ctx.units.kpcPerUnit;
    const rdKpc = profiles?.rd ?? (0.55 * progenitorKpc);
    const maxRKpc = Math.max(4.5 * rdKpc, profiles ? 1.3 * profiles.rHI : 12);
    const bulgeMass = (placed.spec.params.intrinsicLum1e6LsunR * 1e6) * 2.2;
    const discStellarMass = bulgeMass * (1 - Math.min(0.95, placed.spec.params.bulge));
    const dustLeft = placed.map?.dustRemaining ?? 1;

    for (let ir = 0; ir < nR; ir++) {
      const r0 = maxRKpc * (ir / nR) ** 1.3;
      const r1 = maxRKpc * ((ir + 1) / nR) ** 1.3;
      const rKpc = 0.5 * (r0 + r1);
      const drKpc = r1 - r0;
      const rScene = rKpc / progenitorKpc;
      const dPhi = (2 * Math.PI) / nPhi;
      const areaPc2 = rKpc * drKpc * dPhi * 1e6;

      const gasSigma = profiles
        ? (atomicColumn(profiles, rKpc) + molecularColumn(profiles, rKpc)) * dustLeft
        : 0;
      const localOh = profiles ? oh12(profiles, rKpc) : 8.69;
      const dustSigma = gasSigma * dustToGas(localOh);
      const starSigma = (discStellarMass / (2 * Math.PI * (rdKpc * 1000) ** 2)) * Math.exp(-rKpc / rdKpc);
      if (gasSigma + starSigma <= 0) continue;

      const parcelGas = gasSigma * areaPc2;
      const parcelDust = dustSigma * areaPc2;
      const parcelStars = starSigma * areaPc2;

      for (let ip = 0; ip < nPhi; ip++) {
        const phi = (ip + 0.5) * dPhi;
        const px = rScene * Math.cos(phi);
        const py = rScene * Math.sin(phi);
        const pz = evalDiscWarpZ(ctx, rScene, phi);
        const worldGas = mapPositionKpc(placed.map, context.kpcPerSceneUnit, [px, py, pz], false, 'gas', 0, sample);
        const stretch = sample.stretch;
        const relax = sample.relax ?? 0;

        totalGasMsun += parcelGas;
        totalDustMsun += parcelDust;
        totalStarsMsun += parcelStars;

        const u = worldGas[0] / cellKpc;
        const v = worldGas[1] / cellKpc;
        const w = worldGas[2] / cellKpc;
        const i0 = Math.floor(u - 0.5);
        const j0 = Math.floor(v - 0.5);
        const k0 = Math.floor(w - 0.5);
        const fx = u - 0.5 - i0;
        const fy = v - 0.5 - j0;
        const fz = w - 0.5 - k0;

        for (let dz = 0; dz <= 1; dz++) {
          const wz = dz ? fz : 1 - fz;
          for (let dy = 0; dy <= 1; dy++) {
            const wy = wz * (dy ? fy : 1 - fy);
            for (let dx = 0; dx <= 1; dx++) {
              const weight = wy * (dx ? fx : 1 - fx);
              if (weight <= 0) continue;
              const key = parcelCellKey(i0 + dx, j0 + dy, k0 + dz);
              let entry = cells.get(key);
              if (!entry) {
                entry = {
                  weight: 0,
                  originSumX: 0,
                  originSumY: 0,
                  originSumZ: 0,
                  gasMassMsun: 0,
                  dustMassMsun: 0,
                  stellarMassMsun: 0,
                  stretchSum: 0,
                  relaxSum: 0,
                };
                cells.set(key, entry);
              }
              const massWeight = weight * (parcelGas + parcelStars);
              entry.weight += massWeight;
              entry.originSumX += massWeight * (px * progenitorKpc);
              entry.originSumY += massWeight * (py * progenitorKpc);
              entry.originSumZ += massWeight * (pz * progenitorKpc);
              entry.gasMassMsun += weight * parcelGas;
              entry.dustMassMsun += weight * parcelDust;
              entry.stellarMassMsun += weight * parcelStars;
              entry.stretchSum += massWeight * stretch;
              entry.relaxSum += massWeight * relax;
            }
          }
        }
      }
    }
  }

  return { cellKpc, cells, totalGasMsun, totalDustMsun, totalStarsMsun };
}

export function sampleMeetingMatter(
  grid: MeetingParcelGrid,
  pointKpc: Vec3Kpc,
  starburstGain = 1,
): CarriedMeetingMatter {
  const cellAreaPc2 = (grid.cellKpc * 1000) ** 2;
  const ix = Math.floor(pointKpc[0] / grid.cellKpc);
  const iy = Math.floor(pointKpc[1] / grid.cellKpc);
  const iz = Math.floor(pointKpc[2] / grid.cellKpc);
  const entry = grid.cells.get(parcelCellKey(ix, iy, iz));
  if (!entry || entry.weight <= 0) {
    return {
      gasColumnMsunPc2: 0,
      molecularShare: 0,
      dustColumnMsunPc2: 0,
      stellarColumnMsunPc2: 0,
      stretch: 1,
      relaxedShare: 0,
      starburstFactor: starburstGain,
      canonicalOriginKpc: pointKpc,
    };
  }
  const gasColumn = entry.gasMassMsun / cellAreaPc2;
  // source: Bigiel et al. 2008 AJ 136 2846 atomic-to-molecular transition near 10-12 Msun/pc^2
  const molecularShare = gasColumn > 0 ? 1 / (1 + (11 / gasColumn) ** 2.2) : 0;
  const invWeight = 1 / entry.weight;
  return {
    gasColumnMsunPc2: gasColumn,
    molecularShare,
    dustColumnMsunPc2: entry.dustMassMsun / cellAreaPc2,
    stellarColumnMsunPc2: entry.stellarMassMsun / cellAreaPc2,
    stretch: entry.stretchSum * invWeight,
    relaxedShare: entry.relaxSum * invWeight,
    starburstFactor: starburstGain * (1 + 1.5 * molecularShare),
    canonicalOriginKpc: [
      entry.originSumX * invWeight,
      entry.originSumY * invWeight,
      entry.originSumZ * invWeight,
    ],
  };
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
        const d = Math.hypot(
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
