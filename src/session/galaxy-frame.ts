import { childFrame, PC_PER_KPC, type Frame } from '../core/frames';
import { galaxyScale } from '../makers/galaxy/scene/units';
import { drawnSeed } from '../universe/address';
import { keyOf, NOW, type Sky } from '../universe/catalogue';
import type { Address } from '../universe/interface';
import { SCENE_RADIUS } from '../universe/scene-frames';
import { axesOf } from '../universe/sky';
import { galaxyScene } from './galaxy-scene';

/** A galaxy as the universe has it: where it stands, how it is turned, what it is made of. Its frame is named by its address. */
export function galaxyIn(sky: Sky, root: Frame, address: Address) {
  const record = sky.recordNow(address, NOW.etaNow), params = galaxyScene(record.galaxy, drawnSeed(sky.web.seed, record.address)), unitPc = galaxyScale(params) * PC_PER_KPC;
  const frame = childFrame(root, { ...record.place, id: keyOf(record.address), kind: 'galaxy', radius: SCENE_RADIUS, rotation: axesOf(record.axis, record.turn).flat(), unitPc });
  return { record, params, frame };
}
