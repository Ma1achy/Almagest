import { drawnKind, wgslName, type AnyKind } from '../engine/things/kind';
import { oldWgsl } from '../makers/craft/laid/dress/text';
import beingWgsl from '../makers/fauna/plans/being.wgsl?raw';
import wgsl from '../makers/fauna/animal.wgsl?raw';

export const drawnAnimal = <K extends AnyKind>(world: K) => drawnKind(world, { wgsl: `${oldWgsl}\n${beingWgsl}\n${wgsl.replaceAll('KIND_', `${wgslName(world.id)}_`)}` });
