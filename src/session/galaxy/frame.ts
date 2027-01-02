import { succeeded } from '../../core/result';
import { childFrame, PC_PER_KPC, type Frame } from '../../core/physics/frames/coordinates';
import { galaxyScale } from '../../makers/cosmos/galaxy/scene/units';
import { drawnSeed } from '../../universe/address/index';
import { keyOf, type Sky } from '../../universe/catalogue/index';
import type { Address, Place } from '../../universe/interface';
import { TODAY, type Now } from '../../universe/time/now';
import { SCENE_RADIUS } from '../../universe/time/scene-frames';
import { axesOf } from '../../universe/sky/index';
import { designedRecord } from '../../makers/cosmos/galaxy/laws/designed';
import { NONE, type Common } from '../../universe/common';
import { realStarsOver } from '../../makers/shared/laid/face';
import { galaxyScene, tiered } from './scene';

export function galaxyIn(sky: Sky, root: Frame, address: Address, now: Pick<Now, 'eta'> = TODAY, eye?: Place, how: Common = NONE) {
  const found = sky.recordNow(address, now.eta, false, eye);
  if (!found.ok) return found;
  const record = found.value, designed = designedRecord(how, keyOf(record.address))?.drawn;
  const made = designed ? tiered(structuredClone(designed), 'desktop_96k') : galaxyScene(record.galaxy, drawnSeed(sky.web.seed, record.address), undefined, record.eta, sky.law);
  const params = realStarsOver({ seed: sky.web.seed, how }, keyOf(record.address)) ? { ...made, solarNeighbourhood: true } : made;
  const unitPc = galaxyScale(params) * PC_PER_KPC;
  const frame = childFrame(root, { ...record.place, id: keyOf(record.address), kind: 'galaxy', radius: SCENE_RADIUS, rotation: axesOf(record.axis, record.turn).flat(), unitPc });
  return succeeded({ record, params, frame });
}
