export * from './world';
import { spaceStation as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import craftWgsl from '../../../engine/render/shaders/craft.wgsl?raw';
import { STUFF_WORDS, stuffCode } from '../../../makers/built/craft/stuff';
import wgsl from './draw.wgsl?raw';

export const spaceStation = drawnKind(world, { gloss: true, wgsl: `${STUFF_WORDS}\n${craftWgsl}\n${stuffCode('space_station')}\n${wgsl}` });
