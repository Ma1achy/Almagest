import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { Address } from '../interface';
import type { Eye } from '../ages/seen';
import type { Answer, UniverseAsked } from '../address/faces';

export interface WebRequest extends UniverseAsked {
  readonly mode?: Eye['mode'];
  readonly stoppedAt?: Eye['stoppedAt'];
}

export interface GalaxyNear { readonly address: Address; readonly atMpc: Vec3; readonly haloMassSun: number; readonly starMassSun: number }
export interface WebAround {
  overdensity(atMpc: Vec3, cellMpc: number): Answer<number>;
  flowKmS(atMpc: Vec3): Answer<Vec3>;
  galaxies(middleMpc: Vec3, radiusMpc: number, most: number): readonly GalaxyNear[];
}

declare module '../address/faces' {
  interface Faces { readonly web: Face<WebAround> }
}
