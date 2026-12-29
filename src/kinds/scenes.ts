/** Scenes of every kind, by its id. For tests and tools only: the page does not load them. */
import type { KindScene } from '../engine/scene';
import { scenes as alienAnimal } from './alien-animal/scenes';
import { scenes as beechWood } from './beech-wood/scenes';
import { scenes as standingMist } from './standing-mist/scenes';
import { scenes as farWood } from './far-wood/scenes';
import { scenes as alienThings } from './alien-things/scenes';
import { scenes as fern } from './fern/scenes';
import { scenes as floatingIsle } from './floating-isle/scenes';
import { scenes as groundPieces } from './ground-pieces/scenes';
import { scenes as laidThings } from './laid-things/scenes';
import { scenes as thrownMelt } from './thrown-melt/scenes';
import { scenes as hangingRock } from './hanging-rock/scenes';
import { scenes as herb } from './herb/scenes';
import { scenes as laidBuilding } from './laid-building/scenes';
import { scenes as looseStones } from './loose-stones/scenes';
import { scenes as rockWall } from './rock-wall/scenes';
import { scenes as spaceShip } from './space-ship/scenes';
import { scenes as spaceStation } from './space-station/scenes';
import { scenes as tree } from './tree/scenes';
import { scenes as template } from './template/scenes';

export const SCENES: Readonly<Record<string, readonly KindScene[]>> = { template, 'loose-stones': looseStones, 'ground-pieces': groundPieces, 'laid-building': laidBuilding, tree, 'far-wood': farWood, fern, 'space-station': spaceStation, 'space-ship': spaceShip, herb, 'rock-wall': rockWall, 'beech-wood': beechWood, 'floating-isle': floatingIsle, 'standing-mist': standingMist, 'alien-things': alienThings, 'alien-animal': alienAnimal, 'hanging-rock': hangingRock, 'thrown-melt': thrownMelt, 'laid-things': laidThings };
