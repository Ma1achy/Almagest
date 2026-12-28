import { succeeded } from '../../core/result';
import { childFrame, PC_PER_KPC, type Frame } from '../../core/physics/frames/coordinates';
import { galaxyScale } from '../../makers/cosmos/galaxy/scene/units';
import { drawnSeed } from '../../universe/address/index';
import { keyOf, NOW, type Sky } from '../../universe/catalogue/index';
import type { Address } from '../../universe/interface';
import { SCENE_RADIUS } from '../../universe/time/scene-frames';
import { axesOf } from '../../universe/sky/index';
import { galaxyScene } from './scene';

export function galaxyIn(sky: Sky, root: Frame, address: Address) {
  const found = sky.recordNow(address, NOW.etaNow);
  if (!found.ok) return found;
  const record = found.value, params = galaxyScene(record.galaxy, drawnSeed(sky.web.seed, record.address)), unitPc = galaxyScale(params) * PC_PER_KPC;
  const frame = childFrame(root, { ...record.place, id: keyOf(record.address), kind: 'galaxy', radius: SCENE_RADIUS, rotation: axesOf(record.axis, record.turn).flat(), unitPc });
  return succeeded({ record, params, frame });
}
