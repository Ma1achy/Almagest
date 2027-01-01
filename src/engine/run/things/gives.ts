import type { Moment } from '../../../universe/time/clock';
import type { Item } from '../../../makers/shared/records/things';
import type { Answer, Face, Faces, Spot } from '../../../universe/address/faces';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { SolidItemAt } from './solid';
import type { NearGround } from './place';
import type { WorldSites } from '../worlds/sites';
import type { RoomDoor } from '../../../makers/built/towns/buildings/gives';

export interface ThingGround {
  readonly thingGround: {
    readonly ground: Omit<NearGround, 'eyeM' | 'highM'>;
    readonly metresPerUnit: number;
    readonly scene: WorldSites;
  };
}
export interface ThingHere {
  readonly address: string; readonly kind: string; readonly atM: Vec3; readonly heightM: number; readonly item: Item<object, object>;
  readonly level?: number; readonly heightBound?: true;
}
type Ground = Faces['ground'] extends Face<infer Reading> ? Reading : never;

export interface Things {
  readonly ground: Ground;
  readonly missing?: readonly string[];
  near(spot: Spot, radiusM: number, most: number): Answer<readonly ThingHere[]>;
  solids(atM: Vec3, radiusM: number, moment?: Moment): Answer<readonly SolidItemAt[]>;
}
export interface BuildingContact {
  readonly doors: readonly RoomDoor[];
  at(spot: Spot): Answer<readonly SolidItemAt[]>;
}

declare module '../../../universe/address/faces' {
  interface Faces {
    readonly things: Face<Things>;
    readonly 'building-contact': Face<BuildingContact>;
  }
}
