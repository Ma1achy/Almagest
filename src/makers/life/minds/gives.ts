import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { TileAt } from '../../../universe/address/place-key';

import type { BodyAsked } from '../creatures/gives';
import type { MotionWay } from '../../shared/motion/way';
import type { MindsSummary } from '../biospheres/minds';
import type { SpeciesPopulation } from './yield';
import type { AnimalInventory } from './inventory';

export interface MindNow { readonly individual: number; readonly species: string; readonly atM: Vec3; readonly doing: string; readonly why: string }
export interface MindMovement { readonly individual: BodyAsked; readonly way: MotionWay }
export interface Minds {
  movement?(individual: string): Answer<MindMovement>;
  near(spot: Spot, radiusM: number, most: number): Answer<readonly MindNow[]>;
  numbers?(spot: Spot, areaM2: number): Answer<MindsSummary>;
  census?(spot: Spot, areaM2: number, species: string): Answer<readonly SpeciesPopulation[]>;
  inventory?(where: Spot | TileAt): Promise<Answer<AnimalInventory>>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly minds: Face<Minds> }
}
