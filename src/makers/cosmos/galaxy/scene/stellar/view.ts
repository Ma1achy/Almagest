import type { Vector3 } from '../../../../../core/math/vec';

export interface StellarView {
  eye: Vector3;
  origin: Vector3;
  shift: number;
  axial: number;
  rotation: Float64Array;
  focalPx: number;
  widthPx: number;
  heightPx: number;
  nearClip?: number;
  key: string;
}
