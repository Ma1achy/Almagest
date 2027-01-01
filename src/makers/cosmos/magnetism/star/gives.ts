import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Answer, Spot } from '../../../../universe/address/faces';
import type { SunNow } from './sun-rows';

export interface StarSkin { readonly temperatureK: number; readonly fieldT: number; readonly upMS: number }
export interface StarNow { readonly laid: SunNow | null; skin(spot: Spot): Answer<StarSkin>; wind(distanceM: number): Answer<{ readonly speedMS: number; readonly kgM3: number; readonly fieldT: number }>; readonly pole: Vec3 }

declare module '../../../../universe/address/faces' {
  interface Faces { readonly stars: Face<StarNow> }
}
