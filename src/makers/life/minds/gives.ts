import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Answer, Spot } from '../../../universe/address/faces';

export interface MindNow { readonly individual: number; readonly species: string; readonly atM: Vec3; readonly doing: string; readonly why: string }
export interface Minds { near(spot: Spot, radiusM: number, most: number): Answer<readonly MindNow[]> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly minds: Face<Minds> }
}
