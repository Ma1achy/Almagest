import { basesOf, type Bases } from './bases';
import { bodies, plants } from '../families/life/body';
import { buildings } from '../families/building';
import { creatures } from '../families/life/creature';
import { lands } from '../families/land';
import { movers } from '../families/mover';
import { peoples } from '../families/life/people';
import { rockWorlds } from '../families/rock-world';
import { spaceWorks } from '../families/space-works';
import { ancestors, drums, hunters, shelled, shells } from '../families/star-life';

let known: Bases | undefined;
export const designs = (): Bases => known ??= basesOf([creatures, bodies, plants, buildings, lands, rockWorlds, peoples, ancestors, shells, shelled, hunters, drums, movers, ...spaceWorks]);
