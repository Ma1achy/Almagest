export * from './world';
import { spaceStation as world } from './world';
import { drawnKind } from '../../engine/kind';
import craftWgsl from '../../makers/craft/craft.wgsl?raw';
import { STUFF_WORDS, stuffCode } from '../../makers/craft/stuff';
import wgsl from './station.wgsl?raw';

export const spaceStation = drawnKind(world, { gloss: true, wgsl: `${STUFF_WORDS}\n${craftWgsl}\n${stuffCode('space_station')}\n${wgsl}` });
