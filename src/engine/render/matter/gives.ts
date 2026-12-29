import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Answer, Spot } from '../../../universe/address/faces';

export interface SurfaceHere { readonly stuffId: string; readonly normal: Vec3; readonly roughness: number; readonly coveredM: number }
export interface PictureOf { surface(spot: Spot): Answer<SurfaceHere> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly picture: Face<PictureOf> }
}
