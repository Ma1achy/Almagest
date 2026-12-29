/** Every kind there is, one line each. The engine reads this list and names none of them. */
import type { AnyKind } from '../engine/kind';
import { alienAnimal } from './alien-animal/index';
import { animal } from './animal/index';
import { farWood } from './far-wood/index';
import { alienThings } from './alien-things/index';
import { fern } from './fern/index';
import { floatingIsle } from './floating-isle/index';
import { groundPieces } from './ground-pieces/index';
import { herb } from './herb/index';
import { laidBuilding } from './laid-building/index';
import { looseStones } from './loose-stones/index';
import { redDeer } from './red-deer/index';
import { rockPlace } from './rock-place/index';
import { rockWall } from './rock-wall/index';
import { spaceShip } from './space-ship/index';
import { spaceStation } from './space-station/index';
import { tree } from './tree/index';
import { template } from './template/index';

export const KINDS: readonly AnyKind[] = [template, looseStones, groundPieces, laidBuilding, tree, farWood, fern, spaceStation, spaceShip, redDeer, herb, rockWall, floatingIsle, alienThings, alienAnimal, animal, rockPlace];
