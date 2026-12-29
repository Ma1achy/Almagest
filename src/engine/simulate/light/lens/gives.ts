import type { FramePosition, Vec3 } from '../../../../core/physics/frames/coordinates';
import type { PathMass } from './path';

export interface LensSight { readonly from: FramePosition; readonly direction: Vec3; readonly wideRad: number; readonly farthestM: number }
export interface Lens { masses(sight: LensSight, most: number): readonly PathMass[] }

declare module '../../../../universe/address/faces' {
  interface Faces { readonly lens: Face<Lens> }
}
