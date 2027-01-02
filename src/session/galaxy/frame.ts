import { succeeded } from '../../core/result';
import { childFrame, PC_PER_KPC, type Frame } from '../../core/physics/frames/coordinates';
import { galaxyScale } from '../../makers/cosmos/galaxy/scene/units';
import { keyOf, type Sky } from '../../universe/catalogue/index';
import type { Address, Place } from '../../universe/interface';
import { TODAY, type Now } from '../../universe/time/now';
import { SCENE_RADIUS } from '../../universe/time/scene-frames';
import { axesOf } from '../../universe/sky/index';
import { NONE, type Common } from '../../universe/common';
import { paramsOf } from './drawn';

export function galaxyIn(sky: Sky, root: Frame, address: Address, now: Pick<Now, 'eta'> = TODAY, eye?: Place, how: Common = NONE) {
  const found = sky.recordNow(address, now.eta, false, eye);
  if (!found.ok) return found;
  const record = found.value, params = paramsOf({ seed: sky.web.seed, how }, record, record.eta, sky.law);
  const unitPc = galaxyScale(params) * PC_PER_KPC;
  const frame = childFrame(root, { ...record.place, id: keyOf(record.address), kind: 'galaxy', radius: SCENE_RADIUS, rotation: axesOf(record.axis, record.turn).flat(), unitPc });
  return succeeded({ record, params, frame });
}
