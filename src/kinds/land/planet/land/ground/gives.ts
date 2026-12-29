import type { LandformHere } from '../../../../../makers/land/terrain/landforms/gives';
import type { Land } from '../../../../../makers/land/planet-sites/land/ground/relief';
import type { PlacedPassage } from '../../../../../makers/land/terrain/landforms/water/channels/passage';
import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import type { Answer, Spot } from '../../../../../universe/address/faces';

export interface GroundPlace {
  readonly forms?: readonly LandformHere[];
  readonly heightM: number; readonly normal: Vec3; readonly rockId: string; readonly looseM: number; readonly incisionM?: number; readonly flowM3S?: number }
export interface Ground {
  readonly land?: Land;
  readonly radiusM: number;
  at(spot: Spot): Answer<GroundPlace>;
  passagesNear?(atM: Vec3, radiusM: number): Answer<readonly PlacedPassage[]>;
}

declare module '../../../../../universe/address/faces' {
  interface Faces { readonly ground: Face<Ground> }
}
