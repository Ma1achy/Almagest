import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { GalaxyLaws } from './face';
import type { WebPlaceState } from './structure/between';
import type { Answer } from '../../../../universe/address/faces';

export interface BetweenGalaxies { gas(atMpc: Vec3): Answer<WebPlaceState> }

declare module '../../../../universe/address/faces' {
  interface Faces { readonly galaxy: Face<GalaxyLaws>; readonly 'between-galaxies': Face<BetweenGalaxies> }
}
