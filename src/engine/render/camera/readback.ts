import type { CameraGeometryPolicy } from '../../../core/camera/state';
import type { SessionLinearTap as LinearSceneStage } from './observe/stages';

export interface LinearReadbackOptions {
  width?: number;
  height?: number;
  bandIds?: [string, string, string];
  bandWavelengthsUm?: [number, number, number];
  stage?: LinearSceneStage;
  geometryPolicy?: CameraGeometryPolicy;

  pixelScaleArcsec?: number;
}
export interface ReadbackUnits {
  fluxUnit: 'nMgy/px' | 'dimensionless';
  pixelScaleArcsec: number;
  pixelScaleBasis: 'caller-declared' | 'camera';
}
export interface LinearReadback extends ReadbackUnits {
  planar: Float32Array;
  width: number;
  height: number;
  stage: LinearSceneStage;
}
