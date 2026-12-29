import type { StarLifeFace } from './face';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Answer } from '../../../universe/address/faces';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { StarTree } from '../../cosmos/galaxy/subsystems/stars/gives';

export interface StarLifeNeighbour {
  readonly address: PlaceKey;
  readonly atPc: Vec3;
  readonly gasPerCm3: number;
}

export interface StarLifeTree extends StarTree {
  readonly starLife: {
    locate(address: PlaceKey): Answer<StarLifeNeighbour>;
    within(centrePc: Vec3, reachPc: number): Answer<readonly StarLifeNeighbour[]>;
  };
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly 'star-life': Face<StarLifeFace> }
}
