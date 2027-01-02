import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { ParticleSourceRecord } from '../../../makers/shared/particles/types';
import type { Moment } from '../../../universe/time/clock';
import type { EnvironmentSpec } from '../../../makers/shared/motion/record';
import type { WindField } from '../../../makers/shared/motion/wind';
import type { ClothSpec } from '../../simulate/motion/cloth';
import type { FallingPieceSpec } from '../../simulate/motion/pieces';
import type { WaterSurfaceSpec, WaterWaveComponent } from '../../simulate/motion/water';
import type { FlatSpace } from '../debug-picture/scene';
import type { LampGiver, PointGiver, Projection, SurfaceHitGrid } from '../picture/contract';

export interface MotionPassSwitches {
  readonly bones: boolean;
  readonly cloth: boolean;
  readonly water: boolean;
  readonly pieces: boolean;
  readonly particles: boolean;
  readonly raster: boolean;
  readonly shadows: boolean;
  readonly blur: boolean;
}

export const ALL_MOTION_PASSES: MotionPassSwitches = {
  bones: true,
  cloth: true,
  water: true,
  pieces: true,
  particles: true,
  raster: true,
  shadows: true,
  blur: true,
};

export interface MotionCameraFrame {
  readonly originM: Vec3;
  readonly right: Vec3;
  readonly down: Vec3;
  readonly back: Vec3;
  readonly projection: Projection;
}

export interface MotionCameraPair {
  readonly now: MotionCameraFrame;
  readonly prev: MotionCameraFrame;
  readonly shutterS: number;
}

export interface SkinnedVertex {
  readonly posM: Vec3;
  readonly normal: Vec3;
  readonly joints: readonly [number, number, number, number];
  readonly weights: readonly [number, number, number, number];
  readonly albedo: Vec3;
  readonly emissiveScale?: number;
  readonly roughness?: number;
}

export type SurfacePattern = 'none' | 'grid' | 'meadow' | 'seabed' | 'rock';

export interface SkinnedMeshRecord {
  readonly id: string;
  readonly emitterId?: number;
  readonly vertices: readonly SkinnedVertex[];
  readonly indices: readonly number[];
  readonly jointsNow: Float32Array;
  readonly jointsPrev: Float32Array;
  readonly castsShadow?: boolean;
  readonly transmission?: Vec3;
  readonly translucent?: boolean;
}

export interface ClothRenderRecord {
  readonly spec: ClothSpec;
  readonly wind: WindField;
  readonly env: EnvironmentSpec;
  readonly albedo: Vec3;
  readonly backAlbedo?: Vec3;
  readonly emitterId?: number;
  readonly castsShadow?: boolean;
  readonly distanceM?: number;
}

export interface WaterRenderRecord {
  readonly spec: WaterSurfaceSpec;
  readonly waves?: readonly WaterWaveComponent[];
  readonly albedo: Vec3;
  readonly foamAlbedo?: Vec3;
  readonly transmission?: Vec3;
  readonly emitterId?: number;
  readonly distanceM?: number;
}

export interface PieceMeshTemplate {
  readonly positionsM: readonly Vec3[];
  readonly normals: readonly Vec3[];
  readonly indices: readonly number[];
}

export interface PieceRenderRecord {
  readonly spec: FallingPieceSpec;
  readonly env: EnvironmentSpec;
  readonly wind: WindField;
  readonly albedo: Vec3;
  readonly emitterId?: number;
  readonly castsShadow?: boolean;
  readonly template?: PieceMeshTemplate;
}

export interface ParticleRenderRecord {
  readonly source: ParticleSourceRecord;
  readonly distanceToCameraM: number;
  readonly emitterId?: number;
}

export interface StaticSurfaceRecord {
  readonly id: string;
  readonly vertices: readonly { readonly posM: Vec3; readonly normal: Vec3; readonly albedo: Vec3; readonly emissiveScale?: number; readonly roughness?: number }[];
  readonly indices: readonly number[];
  readonly emitterId?: number;
  readonly castsShadow?: boolean;
  readonly transmission?: Vec3;
  readonly surfacePattern?: SurfacePattern;
}

export interface MotionAtmosphereSpec {
  readonly planetRadiusM: number;
  readonly scaleHeightM: number;
  readonly verticalTransmission: Vec3;
  readonly verticalScatter: Vec3;
  readonly asymmetryG: number;
  readonly horizonHazePerM?: number;
}

export interface MotionLighting {
  readonly sunDir: Vec3;
  readonly sunIrradianceWm2: Vec3;
  readonly skyRadianceWm2Sr: Vec3;
  readonly groundBounceWm2Sr: Vec3;
  readonly underwaterAbsorptionPerM?: Vec3;
  readonly underwaterScatterWm2Sr?: Vec3;
  readonly atmosphere?: MotionAtmosphereSpec;
  readonly gridCellM?: number;
  readonly lamps?: readonly LampGiver[];
}

export interface MotionScene {
  readonly moment: Moment;
  readonly prevMoment: Moment;
  readonly camera: MotionCameraPair;
  readonly lighting: MotionLighting;
  readonly skinned: readonly SkinnedMeshRecord[];
  readonly cloths: readonly ClothRenderRecord[];
  readonly waters: readonly WaterRenderRecord[];
  readonly pieces: readonly PieceRenderRecord[];
  readonly particles: readonly ParticleRenderRecord[];
  readonly statics?: readonly StaticSurfaceRecord[];
}

export interface MotionSpace extends FlatSpace {
  motion?: MotionScene;
}

export interface MotionBudget {
  readonly maxVerticesPerSlice: number;
  readonly maxTilesPerSlice: number;
  readonly maxWorkPerSlice: number;
  readonly maxParticlesPerSlice: number;
  readonly guardMs: number;
}

// source: capped per-slice work units keep every compute dispatch well below the 100 ms GPU guard on plain devices.
export const DEFAULT_MOTION_BUDGET: MotionBudget = {
  maxVerticesPerSlice: 32_768,
  maxTilesPerSlice: 64,
  maxWorkPerSlice: 16_384,
  maxParticlesPerSlice: 32_768,
  guardMs: 100,
};

export interface MotionWorkCounts {
  readonly skinnedVertices: number;
  readonly clothVertices: number;
  readonly waterVertices: number;
  readonly pieceVertices: number;
  readonly staticVertices: number;
  readonly totalVertices: number;
  readonly totalTriangles: number;
  readonly particleSlots: number;
  readonly particlesAlive: number;
  readonly rasterTiles: number;
  readonly rasterPixelsHit: number;
  readonly triangleTests: number;
  readonly blurPixels: number;
  readonly slices: number;
  readonly bytes: number;
}

export interface MotionBlurConfig {
  readonly taps: number;
  readonly shutterScale: number;
  readonly maxBlurPx: number;
  readonly depthSoftM: number;
}

export const DEFAULT_BLUR_CONFIG: MotionBlurConfig = {
  taps: 9,
  shutterScale: 1.0,
  maxBlurPx: 24,
  depthSoftM: 0.25,
};

export interface MotionRenderOutput {
  readonly surfaceHits: SurfaceHitGrid;
  readonly points: readonly PointGiver[];
  readonly counts: MotionWorkCounts;
  readonly switches: MotionPassSwitches;
}

export type MotionRenderFault =
  | { readonly kind: 'outside-law'; readonly law: 'motion-render'; readonly says: string }
  | { readonly kind: 'motion-limit'; readonly bytes: number; readonly limitBytes: number }
  | { readonly kind: 'motion-device'; readonly message: string };
