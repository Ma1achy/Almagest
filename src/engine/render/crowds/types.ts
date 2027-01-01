import type { Metres, Pixels, Seconds, UnitInterval } from '../../../core/units';
import type { Quat, Vector3 } from '../../../core/math/vec';

export const PASS_BIT = {
  hierarchical: 1,
  frustum: 2,
  size: 4,
  occlusion: 8,
  lod: 16,
  sort: 32,
  growth: 64,
  passing: 128,
} as const;

export const CELL_BIT = {
  ready: 1,
  replaced: 2,
  keepPoint: 4,
} as const;

export const INSTANCE_BIT = {
  live: 1,
  keepPoint: 2,
  opaque: 4,
  thin: 8,
  sized: 16,
  mirrored: 32,
} as const;

// source: 64k instances per compute slice keeps dispatch well under the 100 ms GPU guard.
export const MAX_INSTANCES_PER_SLICE = 65_536;
export const MAX_LOD_LEVELS = 16;
export const DEFAULT_SORT_BINS = 16;
export const CELL_WORDS = 16;
export const INSTANCE_WORDS = 32;
export const ARCHETYPE_WORDS = 8;
export const BUCKET_WORDS = 8;
export const VISIBLE_WORDS = 4;
export const INDIRECT_WORDS = 5;
export const STATS_WORDS = 16;
export const CELL_VIS_CULLED = 0;
export const CELL_VIS_KEEP = 1;
export const CELL_VIS_NOT_READY = 2;
export const CELL_VIS_REPLACED = 3;
export const NO_PARENT_CELL = 0xffffffff;

export interface CrowdSwitches {
  readonly hierarchicalCull: boolean;
  readonly frustumCull: boolean;
  readonly sizeCull: boolean;
  readonly occlusionCull: boolean;
  readonly lodSelect: boolean;
  readonly depthSort: boolean;
  readonly parentGrowth: boolean;
  readonly levelsPass?: boolean;
  readonly useReference: boolean;
}

export const ALL_CROWD_SWITCHES: CrowdSwitches = {
  hierarchicalCull: true,
  frustumCull: true,
  sizeCull: true,
  occlusionCull: true,
  lodSelect: true,
  depthSort: true,
  parentGrowth: true,
  useReference: false,
};

export interface CrowdLodSpec {
  readonly key: string;
  readonly indexCount: number;
  readonly firstIndex: number;
  readonly baseVertex: number;
  readonly resident: boolean;
  readonly ripe?: number;
  readonly errorM: Metres;
  readonly lowerM: Metres;
  readonly vertexBytes?: number;
  readonly indexBytes?: number;
}

export interface CrowdArchetypeSpec {
  readonly key: string;
  readonly lods: readonly CrowdLodSpec[];
  readonly emittedWm2Sr: readonly [number, number, number];
  readonly transmission: number;
  readonly pointRadiusM: Metres;
}

export interface CrowdCellSpec {
  readonly key: string;
  readonly owner: string;
  readonly frameIndex: number;
  readonly center: Vector3;
  readonly radiusM: Metres;
  readonly parentIndex: number;
  readonly ready: boolean;
  readonly replaced: boolean;
  readonly keepPoint?: boolean;
  readonly shows?: readonly [begins: UnitInterval, ends: UnitInterval];
  readonly gives?: readonly [near: UnitInterval, far: UnitInterval];
  readonly bornS: Seconds;
  readonly growS: Seconds;
  readonly coarseLowerM: Metres;
  readonly minPixelSize: Pixels;
}

export interface CrowdInstanceSpec {
  readonly cellIndex: number;
  readonly archetypeIndex: number;
  readonly position: Vector3;
  readonly radiusM: Metres;
  readonly scaleM: Metres;
  readonly rotation: Quat;
  readonly parentOffset?: Vector3;
  readonly bornS?: Seconds;
  readonly emitterId?: number;
  readonly keepPoint?: boolean;
  readonly opaque?: boolean;
  readonly reflectance: readonly [number, number, number];
  readonly emittedScale?: number;
  readonly thin?: boolean;
  readonly sized?: boolean;
  readonly mirrored?: boolean;
  readonly lot?: number;
  readonly centre?: Vector3;
  readonly whole?: { readonly centre: Vector3; readonly radiusM: Metres };
}
export interface PackedInstances {
  readonly data: Float32Array<ArrayBuffer>;
  readonly count: number;
}

export interface CrowdViewport {
  readonly width: Pixels;
  readonly height: Pixels;
  readonly nearM: Metres;
  readonly targetErrorPx: Pixels;
  readonly minSizePx: Pixels;
  readonly innerM?: Metres;
  readonly logDepthSpan?: number;
}

export interface LevelEye { readonly rows: Float32Array; readonly nearM: Metres; readonly targetErrorPx: Pixels; readonly errorM?: Metres }
export interface CrowdPlan extends CrowdViewport {
  readonly levelsBy?: LevelEye;
  readonly switches: CrowdSwitches;
  readonly archetypes: readonly CrowdArchetypeSpec[];
  readonly cells: readonly CrowdCellSpec[];
}
export interface CrowdSceneInput extends CrowdPlan {
  readonly instances: readonly CrowdInstanceSpec[];
}

export interface CrowdCounts {
  readonly sentInstances: number;
  readonly drawnInstances: number;
  readonly hiddenInstances: number;
  readonly culledFrustum: number;
  readonly culledSmall: number;
  readonly culledOccluded: number;
  readonly culledByCell: number;
  readonly culledNotReady: number;
  readonly culledReplaced: number;
  readonly drawnByLod: readonly [number, number, number, number];
  readonly trianglesDrawn: number;
  readonly lodFallbackCoarser: number;
  readonly activeBuckets: number;
  readonly slices: number;
  readonly bufferBytes: number;
}

export interface IndirectBucketDraw {
  readonly bucketIndex: number;
  readonly archetypeIndex: number;
  readonly lodIndex: number;
  readonly indexCount: number;
  readonly instanceCount: number;
  readonly firstIndex: number;
  readonly baseVertex: number;
  readonly firstInstance: number;
}

export interface SurvivingInstance {
  readonly instanceIndex: number;
  readonly bucketIndex: number;
  readonly archetypeIndex: number;
  readonly lodIndex: number;
  readonly depthM: Metres;
  readonly growShare: number;
  readonly passing?: { readonly begins: number; readonly ends: number };
}

export interface CrowdSlice {
  readonly firstInstance: number;
  readonly instanceCount: number;
  readonly workgroups: number;
}

export type CrowdFault =
  | { readonly kind: 'invalid-crowd'; readonly says: string }
  | { readonly kind: 'crowd-limit'; readonly bytes: number; readonly limitBytes: number }
  | { readonly kind: 'crowd-device'; readonly label: string; readonly cause: unknown };

export function switchesToMask(switches: CrowdSwitches): number {
  let mask = 0;
  if (switches.hierarchicalCull) mask |= PASS_BIT.hierarchical;
  if (switches.frustumCull) mask |= PASS_BIT.frustum;
  if (switches.sizeCull) mask |= PASS_BIT.size;
  if (switches.occlusionCull) mask |= PASS_BIT.occlusion;
  if (switches.lodSelect) mask |= PASS_BIT.lod;
  if (switches.depthSort) mask |= PASS_BIT.sort;
  if (switches.parentGrowth) mask |= PASS_BIT.growth;
  if (switches.levelsPass) mask |= PASS_BIT.passing;
  return mask >>> 0;
}
