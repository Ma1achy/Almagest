import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import type { Answer, Spot } from '../../../../../universe/address/faces';

export interface GroundPlace { readonly heightM: number; readonly normal: Vec3; readonly rockId: string; readonly looseM: number }
export interface Ground { readonly radiusM: number; at(spot: Spot): Answer<GroundPlace> }

declare module '../../../../../universe/address/faces' {
  interface Faces { readonly ground: Face<Ground> }
}
