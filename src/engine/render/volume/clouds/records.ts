import { each } from '../../../../core/math/geometry/components';
import { add, scale, type Vector3 } from '../../../../core/math/vec';
import {
  VOLUME_FLAG_AIR_COUPLED,
  VOLUME_FLAG_MULTI_SCATTER,
  VOLUME_FLAG_SEA_SURFACE,
  VOLUME_FLAG_SELF_SHADOW,
  VOLUME_FLAG_SPHERE_GROUND,
  VOLUME_FLAG_SUN_DISC,
  type VolumeBoundRecord,
  type VolumeLampRecord,
  type VolumeLightGridRecord,
} from '../march';

export interface CloudClusterInput {
  readonly centerEastM: number;
  readonly centerNorthM: number;
  readonly centerHeightM: number;
  readonly boundRadiusM: number;
  readonly puffFirst: number;
  readonly puffCount: number;
  readonly carveScaleM: number;
  readonly flags: number;
}

export interface CloudPuffInput {
  readonly eastM: number;
  readonly northM: number;
  readonly heightM: number;
  readonly radiusM: number;
  readonly squash: number;
  readonly dry: number;
  readonly baseM: number;
  readonly extScale: number;
}

export type CloudSheetInput =
  | {
    readonly kind: 0;
    readonly baseM: number;
    readonly topM: number;
    readonly extPerM: number;
    readonly cover: number;
    readonly cellWidthM: number;
    readonly lumpiness: number;
    readonly rolls: number;
    readonly iceShare: number;
    readonly holes: number;
    readonly dirSin: number;
    readonly dirCos: number;
    readonly seed: number;
  }
  | {
    readonly kind: 1;
    readonly baseM: number;
    readonly topM: number;
    readonly extPerM: number;
    readonly cover: number;
    readonly cellWidthM: number;
    readonly threads: number;
    readonly fallDepthM: number;
    readonly iceShare: number;
    readonly dirSin: number;
    readonly dirCos: number;
    readonly trailEastM: number;
    readonly trailNorthM: number;
    readonly seed: number;
  }
  | {
    readonly kind: 2;
    readonly baseM: number;
    readonly topM: number;
    readonly extPerM: number;
    readonly ampM: number;
    readonly wavelengthM: number;
    readonly centerEastM: number;
    readonly centerNorthM: number;
    readonly halfWidthM: number;
    readonly lackM: number;
    readonly dirSin: number;
    readonly dirCos: number;
    readonly iceShare: number;
    readonly seed: number;
  }
  | {
    readonly kind: 3;
    readonly centerEastM: number;
    readonly centerNorthM: number;
    readonly baseM: number;
    readonly topM: number;
    readonly wideM: number;
    readonly reachM: number;
    readonly roofShare: number;
    readonly leanEast: number;
    readonly leanNorth: number;
    readonly dirSin: number;
    readonly dirCos: number;
    readonly rainMmH: number;
    readonly pouches: number;
    readonly stopM: number;
    readonly seed: number;
    readonly freezeM: number;
  }
  | {
    readonly kind: 4;
    readonly baseM: number;
    readonly topM: number;
    readonly cover: number;
    readonly cellWidthM: number;
    readonly fadeStartM: number;
    readonly fadeEndM: number;
    readonly street: number;
    readonly dirSin: number;
    readonly dirCos: number;
    readonly freezeM: number;
    readonly glaciationM: number;
    readonly seed: number;
  };

export interface CloudFogGridInput {
  readonly dimX: number;
  readonly dimY: number;
  readonly originEastM: number;
  readonly originNorthM: number;
  readonly sizeEastM: number;
  readonly sizeNorthM: number;
  readonly extPerM: number;
  readonly iceShare: number;
  readonly clockH: number;
  readonly windEastMS: number;
  readonly windNorthMS: number;
  readonly farSeaStartNorthM?: number;
  readonly farSeaDepthM?: number;
  readonly cells: Float32Array;
}

export interface CloudVolumeInput {
  readonly east: Vector3;
  readonly north: Vector3;
  readonly up: Vector3;
  readonly surfaceM: number;
  readonly leastM: Vector3;
  readonly sizeM: Vector3;
  readonly freezeM: number;
  readonly glaciationM: number;
  readonly minStepM: number;
  readonly maxSteps?: number;
  readonly dropPhaseG?: number;
  readonly icePhaseG?: number;
  readonly clusters: readonly CloudClusterInput[];
  readonly puffs: readonly CloudPuffInput[];
  readonly sheets: readonly CloudSheetInput[];
  readonly fog?: CloudFogGridInput;
  readonly lamps: readonly VolumeLampRecord[];
  readonly lightGrid?: VolumeLightGridRecord;
  readonly airData?: Float32Array;
  readonly seaSurface?: boolean;
  readonly sunDisc?: boolean;
  readonly sphereGround?: boolean;
  readonly slot?: number;
}

const CLUSTER_FLOATS = 8;
const PUFF_FLOATS = 8;
const SHEET_FLOATS = 24;
const HEADER_FLOATS = 32;

export function cloudBoxBounds(
  east: Vector3,
  north: Vector3,
  up: Vector3,
  surfaceM: number,
  centerEastM: number,
  centerNorthM: number,
  halfEastM: number,
  halfNorthM: number,
  lowHeightM: number,
  highHeightM: number,
): { leastM: Vector3; sizeM: Vector3 } {
  let lo: Vector3 = [Infinity, Infinity, Infinity];
  let hi: Vector3 = [-Infinity, -Infinity, -Infinity];
  for (const de of [-halfEastM, 0, halfEastM]) {
    for (const dn of [-halfNorthM, 0, halfNorthM]) {
      const e = centerEastM + de, n = centerNorthM + dn;
      const dist = Math.hypot(e, n);
      const angle = dist / surfaceM;
      const cosA = Math.cos(angle);
      const sinRatio = dist > 1e-3 ? Math.sin(angle) / dist : 1 / surfaceM;
      const dir: Vector3 = [
        up[0] * cosA + (east[0] * e + north[0] * n) * sinRatio,
        up[1] * cosA + (east[1] * e + north[1] * n) * sinRatio,
        up[2] * cosA + (east[2] * e + north[2] * n) * sinRatio,
      ];
      for (const h of [lowHeightM, highHeightM]) {
        const pt = scale(dir, surfaceM + h);
        lo = each(i => Math.min(lo[i]!, pt[i]!));
        hi = each(i => Math.max(hi[i]!, pt[i]!));
      }
    }
  }
  const padM = Math.max(50, (highHeightM - lowHeightM) * 0.05);
  const leastM = add(lo, [-padM, -padM, -padM]);
  const sizeM = each(i => Math.max(1, hi[i]! - lo[i]! + 2 * padM));
  return { leastM, sizeM };
}

export function packCloudVolume(input: CloudVolumeInput): VolumeBoundRecord {
  const header = new Float32Array(HEADER_FLOATS);
  header.set([...input.east, input.surfaceM], 0);
  header.set([...input.north, input.freezeM], 4);
  header.set([...input.up, input.glaciationM], 8);
  header.set([0, input.clusters.length, 0, input.sheets.length], 12);
  const fog = input.fog;
  if (fog) {
    header.set([0, fog.dimX, fog.dimY, fog.extPerM], 16);
    header.set([fog.originEastM, fog.originNorthM, fog.sizeEastM, fog.sizeNorthM], 20);
    header.set([fog.iceShare, fog.clockH, fog.windEastMS, fog.windNorthMS], 24);
    header.set([fog.farSeaStartNorthM ?? 1e9, fog.farSeaDepthM ?? 0, input.dropPhaseG ?? 0.84, input.icePhaseG ?? 0.76], 28);
  } else {
    header.set([0, 0, 0, 0], 16);
    header.set([0, 0, 1, 1], 20);
    header.set([0, 0, 0, 0], 24);
    header.set([1e9, 0, input.dropPhaseG ?? 0.84, input.icePhaseG ?? 0.76], 28);
  }

  const clusters = new Float32Array(Math.max(CLUSTER_FLOATS, input.clusters.length * CLUSTER_FLOATS));
  input.clusters.forEach((c, i) => {
    clusters.set([c.centerEastM, c.centerNorthM, c.centerHeightM, c.boundRadiusM,
      c.puffFirst, c.puffCount, c.carveScaleM, c.flags], i * CLUSTER_FLOATS);
  });

  const puffs = new Float32Array(Math.max(PUFF_FLOATS, input.puffs.length * PUFF_FLOATS));
  input.puffs.forEach((p, i) => {
    puffs.set([p.eastM, p.northM, p.heightM, p.radiusM, p.squash, p.dry, p.baseM, p.extScale], i * PUFF_FLOATS);
  });

  const sheets = new Float32Array(Math.max(SHEET_FLOATS, input.sheets.length * SHEET_FLOATS));
  let maxExt = input.clusters.length > 0 ? 0.14 : 0;
  if (fog && fog.extPerM > 0) maxExt = Math.max(maxExt, fog.extPerM);
  input.sheets.forEach((s, i) => {
    const at = i * SHEET_FLOATS;
    if (s.kind === 0) {
      sheets.set([0, s.baseM, s.topM, s.extPerM, s.cover, s.cellWidthM, s.lumpiness, s.rolls,
        s.iceShare, s.holes, s.dirSin, s.dirCos, s.seed, 0, 0, 0], at);
      maxExt = Math.max(maxExt, s.extPerM * 1.4);
    } else if (s.kind === 1) {
      sheets.set([1, s.baseM, s.topM, s.extPerM, s.cover, s.cellWidthM, s.threads, s.fallDepthM,
        s.iceShare, s.dirSin, s.dirCos, s.trailEastM, s.trailNorthM, s.seed, 0, 0], at);
      maxExt = Math.max(maxExt, s.extPerM * 2.0);
    } else if (s.kind === 2) {
      sheets.set([2, s.baseM, s.topM, s.extPerM, s.ampM, s.wavelengthM, s.centerEastM, s.centerNorthM,
        s.halfWidthM, s.lackM, s.dirSin, s.dirCos, s.iceShare, s.seed, 0, 0], at);
      maxExt = Math.max(maxExt, s.extPerM * 1.4);
    } else if (s.kind === 3) {
      sheets.set([3, s.centerEastM, s.centerNorthM, s.baseM, s.topM, s.wideM, s.reachM, s.roofShare,
        s.leanEast, s.leanNorth, s.dirSin, s.dirCos, s.rainMmH, s.pouches, s.stopM, s.seed,
        s.freezeM, 0, 0, 0], at);
      maxExt = Math.max(maxExt, 0.08);
    } else {
      sheets.set([4, s.baseM, s.topM, s.cover, s.cellWidthM, s.fadeStartM, s.fadeEndM, s.street,
        s.dirSin, s.dirCos, s.freezeM, s.glaciationM, s.seed, 0, 0, 0], at);
      maxExt = Math.max(maxExt, 0.09);
    }
  });

  const terrain = fog && fog.cells.length > 0 ? fog.cells : new Float32Array(4);
  const clusterCount = input.clusters.length;
  const flags = VOLUME_FLAG_SELF_SHADOW | VOLUME_FLAG_MULTI_SCATTER
    | (input.sphereGround === false ? 0 : VOLUME_FLAG_SPHERE_GROUND)
    | (input.airData && input.airData.length >= 48 ? VOLUME_FLAG_AIR_COUPLED : 0)
    | (input.seaSurface ? VOLUME_FLAG_SEA_SURFACE : 0)
    | (input.sunDisc ? VOLUME_FLAG_SUN_DISC : 0);

  return {
    leastM: input.leastM,
    sizeM: input.sizeM,
    maxExtinctionPerM: maxExt,
    maxEmissionPerM: 0,
    minStepM: input.minStepM,
    up: input.up,
    surfaceM: input.surfaceM,
    recordFirst: 0,
    recordCount: 1,
    lamps: input.lamps,
    lightGrid: input.lightGrid,
    airData: input.airData,
    flags,
    maxSteps: input.maxSteps ?? 192,
    slot: input.slot,
    extras: [header, clusters, puffs, sheets, terrain],
    rebase(offsetsVec4, slices) {
      const h = slices[0]!;
      const clusterShift = offsetsVec4[1]! / 2;
      const puffShift = offsetsVec4[2]! / 2;
      const sheetShift = offsetsVec4[3]! / 6;
      const fogShift = offsetsVec4[4]!;
      h[12] = clusterShift;
      h[14] = sheetShift;
      h[16] = fogShift;
      const cl = slices[1]!;
      for (let i = 0; i < clusterCount; i++) {
        cl[i * CLUSTER_FLOATS + 4] = cl[i * CLUSTER_FLOATS + 4]! + puffShift;
      }
    },
  };
}
