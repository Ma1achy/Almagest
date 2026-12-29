import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Answer } from '../../../../universe/address/faces';

export interface Gravity { pullMS2(atPc: Vec3): Answer<Vec3>; potentialM2S2(atPc: Vec3): Answer<number> }

declare module '../../../../universe/address/faces' {
  interface Faces { readonly gravity: Face<Gravity> }
}
