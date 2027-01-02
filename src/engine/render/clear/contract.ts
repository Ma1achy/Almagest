import type { Suspension } from './suspension';
import type { Vector3 } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Bands } from '../../../core/physics/light/emission/bands';
import type { Channels } from '../picture/bands';
import { LightScene, type Bounds, type Projection } from '../picture/contract';
import type { SkyDomeGrid } from './air';
import type { FoamLaceTile, PhasorRippleTile, SdfBrickRecord } from './grid-fields';
import type { UnderwaterLightField } from './water-field';
import type { CausticNetData } from './caustic-net';
import type { WaveSurfacePage } from './wave-pages';

export type ClearViewMode = 'light' | 'order' | 'refraction' | 'thickness' | 'work';

export const CLEAR_VIEW_CODE: Readonly<Record<ClearViewMode, number>> = {
  light: 0,
  order: 1,
  refraction: 2,
  thickness: 3,
  work: 4,
};

export interface ClearPasses {
  readonly refraction: boolean;
  readonly reflection: boolean;
  readonly thicknessTint: boolean;
  readonly thinFilm: boolean;
  readonly twoSided: boolean;
  readonly subsurface: boolean;
  readonly volumes: boolean;
  readonly caustics: boolean;
  readonly orderIndependent: boolean;
}

export const DEFAULT_CLEAR_PASSES: ClearPasses = {
  refraction: true,
  reflection: true,
  thicknessTint: true,
  thinFilm: true,
  twoSided: true,
  subsurface: true,
  volumes: true,
  caustics: true,
  orderIndependent: true,
};

export const CLEAR_PASS_BIT = {
  refraction: 1 << 0,
  reflection: 1 << 1,
  thicknessTint: 1 << 2,
  thinFilm: 1 << 3,
  twoSided: 1 << 4,
  subsurface: 1 << 5,
  volumes: 1 << 6,
  caustics: 1 << 7,
  orderIndependent: 1 << 8,
} as const;

export function packClearPassMask(passes: ClearPasses, viewMode: ClearViewMode = 'light'): number {
  let mask = 0;
  if (passes.refraction) mask |= CLEAR_PASS_BIT.refraction;
  if (passes.reflection) mask |= CLEAR_PASS_BIT.reflection;
  if (passes.thicknessTint) mask |= CLEAR_PASS_BIT.thicknessTint;
  if (passes.thinFilm) mask |= CLEAR_PASS_BIT.thinFilm;
  if (passes.twoSided) mask |= CLEAR_PASS_BIT.twoSided;
  if (passes.subsurface) mask |= CLEAR_PASS_BIT.subsurface;
  if (passes.volumes) mask |= CLEAR_PASS_BIT.volumes;
  if (passes.caustics) mask |= CLEAR_PASS_BIT.caustics;
  if (passes.orderIndependent) mask |= CLEAR_PASS_BIT.orderIndependent;
  mask |= (CLEAR_VIEW_CODE[viewMode] & 0xf) << 24;
  return mask >>> 0;
}

export interface ThinFilmRecord {
  readonly refractiveIndex: number;
  readonly extinctionK: number;
  readonly thicknessUm: number;
  readonly absorptionPerM: Vec3;
  readonly poreWetness: number;
}

export interface ClearOpticalRecord {
  readonly refractiveIndex: number;
  readonly absorptionPerM: Vec3;
  readonly scatteringPerM: Vec3;
  readonly asymmetryG: number;
  readonly thicknessM: number;
  readonly roughness: number;
  readonly albedo: Vec3;
  readonly metallic: Vec3;
  readonly emissionWm2Sr: Vec3;
  readonly doubleSided: boolean;
  readonly dielectricBoundary: boolean;
  readonly subsurfaceScaleM: number;
  readonly diffuseTransmission?: Vec3;
  readonly film?: ThinFilmRecord;
}

export interface WaveHarmonic {
  readonly dirX: number;
  readonly dirY: number;
  readonly wavenumberPerM: number;
  readonly amplitudeM: number;
  readonly phaseRad: number;
  readonly steepness: number;
}

export interface WaveFieldRecord {
  readonly harmonics: readonly WaveHarmonic[];
  readonly subpixelSlopeVar: number;
  readonly microRippleAmp: number;
  readonly microRippleScaleM: number;
  readonly foamThreshold: number;
  readonly foamAlbedo: Vec3;
  readonly meniscusHeightM: number;
  readonly seed: number;
}

export interface ReliefRecord {
  readonly slopeU: number;
  readonly slopeV: number;
  readonly amplitudeM: number;
  readonly scaleM: number;
  readonly secondaryAmpM: number;
  readonly secondaryScaleM: number;
  readonly ridgeSharpness: number;
  readonly seed: number;
  readonly colourVariation: number;
  readonly wetBandM: number;
  readonly wetLevelM: number;
  readonly secondaryAlbedo?: Vec3;
}

export interface SurfaceMaskRecord {
  readonly mode: 'none' | 'ellipse' | 'lobed' | 'cluster' | 'ring';
  readonly lobeCount: number;
  readonly lobeDepth: number;
  readonly veinStrength: number;
  readonly edgeSoftness: number;
}

export interface SurfaceCragRecord {
  readonly amplitudeM: number;
  readonly scaleM: number;
  readonly seed: number;
  readonly colourVariation: number;
  readonly secondaryAlbedo?: Vec3;
}

export type ClearShape =
  | {
      readonly type: 'quad';
      readonly originM: Vector3;
      readonly uAxis: Vector3;
      readonly vAxis: Vector3;
      readonly halfUM: number;
      readonly halfVM: number;
      readonly waveIndex?: number;
      readonly relief?: ReliefRecord;
      readonly mask?: SurfaceMaskRecord;
    }
  | { readonly type: 'triangle'; readonly aM: Vector3; readonly bM: Vector3; readonly cM: Vector3 }
  | {
      readonly type: 'sphere';
      readonly centreM: Vector3;
      readonly radiusM: number;
      readonly capAxis?: Vector3;
      readonly capMinCos?: number;
      readonly capMaxCos?: number;
      readonly shellThicknessM?: number;
      readonly oblate?: number;
      readonly bandContrast?: number;
      readonly bandSeed?: number;
      readonly secondaryAlbedo?: Vec3;
      readonly crag?: SurfaceCragRecord;
    }
  | {
      readonly type: 'cylinder';
      readonly baseM: Vector3;
      readonly axis: Vector3;
      readonly heightM: number;
      readonly radiusM: number;
      readonly topRadiusM?: number;
      readonly crag?: SurfaceCragRecord;
    }
  | {
      readonly type: 'box';
      readonly centreM: Vector3;
      readonly halfM: Vector3;
      readonly right?: Vector3;
      readonly up?: Vector3;
    };

export interface ClearSurface {
  readonly address: string;
  readonly emitterId?: number;
  readonly shape: ClearShape;
  readonly optical: ClearOpticalRecord;
  readonly interiorMediumIndex?: number;
  readonly exteriorMediumIndex?: number;
  readonly motionPx?: readonly [number, number];
}

export type ClearMediumShape =
  | { readonly type: 'half-space'; readonly normal: Vector3; readonly offsetM: number; readonly waveIndex?: number }
  | { readonly type: 'box'; readonly leastM: Vector3; readonly mostM: Vector3 }
  | { readonly type: 'sphere'; readonly centreM: Vector3; readonly radiusM: number }
  | { readonly type: 'slab'; readonly fromM: number; readonly toM: number; readonly bounds?: Bounds }
  | {
      readonly type: 'plume';
      readonly originM: Vector3;
      readonly driftDir: Vector3;
      readonly heightM: number;
      readonly baseRadiusM: number;
      readonly spreadPerM: number;
      readonly timeS: number;
      readonly seed: number;
    };

export interface ClearSpotLamp {
  readonly address: string;
  readonly emitterId?: number;
  readonly positionM: Vector3;
  readonly direction: Vector3;
  readonly intensityWPerSr: Vec3;
  readonly warmth: number;
  readonly hotRad: number;
  readonly edgeRad: number;
}

export interface MediumDensityRecord {
  readonly baseHeightM: number;
  readonly heightScaleM: number;
  readonly noiseScaleM: number;
  readonly noiseContrast: number;
  readonly seed: number;
}

export interface ClearMedium {
  readonly address: string;
  readonly emitterId?: number;
  readonly shape: ClearMediumShape;
  readonly refractiveIndex: number;
  readonly absorptionPerM: Vec3;
  readonly scatteringPerM: Vec3;
  readonly molecularScatteringPerM: Vec3;
  readonly asymmetryG: number;
  readonly emissionWm3Sr: Vec3;
  readonly ambientIrradianceWm2: Vec3;
  readonly causticWaveIndex?: number;
  readonly causticPlaneOffsetM?: number;
  readonly density?: MediumDensityRecord;
  readonly suspension?: Suspension;
  readonly motionPx?: readonly [number, number];
}

export interface ClearSkyRecord {
  readonly up: Vector3;
  readonly zenithWm2Sr: Vec3;
  readonly horizonWm2Sr: Vec3;
  readonly groundWm2Sr: Vec3;
  readonly sunDir: Vector3;
  readonly sunDiscRad: number;
  readonly sunRadianceWm2Sr: Vec3;
}

export interface ClearSkyDomeBind {
  readonly dome: SkyDomeGrid;
  readonly east: Vector3;
  readonly north: Vector3;
  readonly up: Vector3;
  readonly eyeHeightM: number;
  readonly horizonFloorWm2Sr: Vec3;
  readonly enableVeil?: boolean;
}

export interface ClearWavePagesBind {
  readonly pages: readonly WaveSurfacePage[];
  readonly foamLace?: FoamLaceTile;
  readonly baseSlopeVar: number;
  readonly foamStrength: number;
  readonly foamAlbedo: Vec3;
  readonly foamSeed: number;
  readonly meniscusHeightM: number;
}

export interface ClearCausticNetBind {
  readonly net: CausticNetData;
  readonly originM: Vector3;
  readonly east: Vector3;
  readonly north: Vector3;
  readonly up: Vector3;
  readonly surfaceOffsetM: number;
}

export interface ClearLightFieldBind {
  readonly field: UnderwaterLightField;
  readonly east: Vector3;
  readonly north: Vector3;
  readonly up: Vector3;
  readonly surfaceOffsetM: number;
  readonly radianceScale: number;
  readonly mediumIndex: number;
}

export interface ClearRippleBind {
  readonly tile: PhasorRippleTile;
  readonly wavelengthM: number;
  readonly amplitudeM: number;
  readonly dirU: number;
  readonly dirV: number;
}

export interface ClearWorkStats {
  readonly pixels: number;
  readonly tiles: number;
  readonly passes: number;
  readonly raySamples: number;
  readonly maxRaySamples: number;
  readonly interfaceCrossings: number;
  readonly volumeSteps: number;
  readonly refractionRays: number;
  readonly reflectionRays: number;
  readonly causticSamples: number;
}

export class ClearScene {
  readonly light: LightScene;
  readonly clearSurfaces: ClearSurface[] = [];
  readonly clearMedia: ClearMedium[] = [];
  readonly waves: WaveFieldRecord[] = [];
  readonly sdfBricks: SdfBrickRecord[] = [];
  readonly spotLamps: ClearSpotLamp[] = [];
  sky?: ClearSkyRecord;
  skyDome?: ClearSkyDomeBind;
  wavePages?: ClearWavePagesBind;
  causticNet?: ClearCausticNetBind;
  lightField?: ClearLightFieldBind;
  rippleTile?: ClearRippleBind;
  passes: ClearPasses = DEFAULT_CLEAR_PASSES;
  viewMode: ClearViewMode = 'light';
  maxBounces = 4;
  waterlineRadiusM = 0;

  constructor(
    viewOrLight: Projection | LightScene,
    bands?: Bands,
    channels?: Channels,
  ) {
    if (viewOrLight instanceof LightScene) {
      this.light = viewOrLight;
    } else {
      this.light = new LightScene(viewOrLight, bands!, channels!);
    }
  }

  get view(): Projection {
    return this.light.view;
  }

  get bands(): Bands {
    return this.light.bands;
  }

  get channels(): Channels {
    return this.light.channels;
  }

  addSurface(surface: ClearSurface): number {
    return this.clearSurfaces.push(surface) - 1;
  }

  addMedium(medium: ClearMedium): number {
    return this.clearMedia.push(medium) - 1;
  }

  addWave(wave: WaveFieldRecord): number {
    return this.waves.push(wave) - 1;
  }

  addSdfBrick(brick: SdfBrickRecord): number {
    return this.sdfBricks.push(brick) - 1;
  }

  addSpotLamp(lamp: ClearSpotLamp): number {
    return this.spotLamps.push(lamp) - 1;
  }
}
