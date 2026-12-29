/** Every kind there is, one line each. The engine reads this list and names none of them. */
import type { AnyKind } from '../engine/kind';
import { alienAnimal } from './alien-animal/index';
import { animal } from './animal/index';
import { beechWood } from './beech-wood/index';
import { standingMist } from './standing-mist/index';
import { farWood } from './far-wood/index';
import { alienThings } from './alien-things/index';
import { fern } from './fern/index';
import { floatingIsle } from './floating-isle/index';
import { groundPieces } from './ground-pieces/index';
import { hangingRock } from './hanging-rock/index';
import { herb } from './herb/index';
import { laidBuilding } from './laid-building/index';
import { laidThings } from './laid-things/index';
import { looseStones } from './loose-stones/index';
import { madeThing } from './made-thing/index';
import { oldWorks } from './old-works/index';
import { oldTown } from './old-town/index';
import { rockPlace } from './rock-place/index';
import { rockWall } from './rock-wall/index';
import { seaIsle } from './sea-isle/index';
import { seaLife } from './sea-life/index';
import { thrownMelt } from './thrown-melt/index';
import { tree } from './tree/index';
import { template } from './template/index';

export const KINDS: readonly AnyKind[] = [template, looseStones, groundPieces, laidBuilding, tree, farWood, fern, herb, rockWall, beechWood, floatingIsle, standingMist, alienThings, alienAnimal, hangingRock, thrownMelt, laidThings, animal, rockPlace, seaLife, seaIsle, oldTown, madeThing, oldWorks];
