export * from './world';
import { spaceShip as world } from './world';
import { drawnKind } from '../../engine/kind';
import craftWgsl from '../../makers/craft/craft.wgsl?raw';
import { STUFF_WORDS, stuffCode } from '../../makers/craft/stuff';
import wgsl from './ship.wgsl?raw';

export const spaceShip = drawnKind(world, { gloss: true, wgsl: `${STUFF_WORDS}\n${craftWgsl}\n${stuffCode('space_ship')}\n${wgsl}` });
