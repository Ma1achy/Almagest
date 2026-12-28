import { drawnKind, wgslName, type AnyKind } from '../../../engine/run/things/kind';
import { oldWgsl } from '../../../engine/render/matter/dress/text';
import beingWgsl from '../../../engine/render/shaders/being.wgsl?raw';
import wgsl from '../../../engine/render/shaders/animal.wgsl?raw';

export const drawnAnimal = <K extends AnyKind>(world: K) => drawnKind(world, { wgsl: `${oldWgsl}\n${beingWgsl}\n${wgsl.replaceAll('KIND_', `${wgslName(world.id)}_`)}` });
