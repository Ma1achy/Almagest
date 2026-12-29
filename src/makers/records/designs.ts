import { basesOf, type Bases } from './bases';
import { buildings } from './families/building';
import { creatures } from './families/creature';
import { lands } from './families/land';
import { movers } from './families/mover';
import { rockWorlds } from './families/rock-world';
import { ancestors, drums, hunters, shelled, shells } from './families/star-life';

let known: Bases | undefined;
export const designs = (): Bases => known ??= basesOf([creatures, buildings, lands, rockWorlds, ancestors, shells, shelled, hunters, drums, movers]);
