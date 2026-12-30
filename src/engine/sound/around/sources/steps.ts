import { sayFault } from '../../../../universe/address/faces';
import { len, scale, unit } from '../../../../core/math/vec';
import { byName } from '../../../../core/random/chain';
import { AS_IT_LIES } from '../../../simulate/matter/surface/solid';
import { matterAt } from '../contact-world';
import { heard, placedM, quiet, type Around, type Layer } from '../here';

// source: PRIOR: a person's stride at a walk, and a person's weight.
const STRIDE_M = 0.75, WALKER_KG = 70;
const STILL_MPS = 0.2, EARS_M = 1.7, DOWN_M = 6;

export function stepLayer(here: Around): Layer {
  const { walker, contact, waters } = here, speed = walker.speedMps;
  if (speed < STILL_MPS) return quiet('steps', 'nobody is walking');
  if (!contact.ok) return quiet('steps', sayFault(contact.error));
  const up = unit(walker.atM), hit = contact.value.sweep(walker.atM, scale(up, -DOWN_M), 0);
  if (!hit.ok) return quiet('steps', sayFault(hit.error));
  if (!hit.value) return quiet('steps', 'there is nothing under the feet');
  const { stuff, stuffId, what, atM } = hit.value;
  const matter = matterAt(here.substances, len(atM) - here.radiusM, atM, stuffId, stuff);
  if (!matter.ok) return quiet('steps', sayFault(matter.error));
  const state = { ...AS_IT_LIES, wet: matter.value.wet };
  let ground = matter.value.row;
  if (stuff === undefined && here.substances.ok) {
    const at = here.substances.value.at({ direction: up, cellM: 1, heightM: len(atM) - here.radiusM });
    if (!at.ok) return quiet('steps', sayFault(at.error));
    ground = at.value.recipe;
    state.wet = at.value.wet;
  }
  const wet = waters.ok ? waters.value.at({ direction: up, cellM: 1 }) : undefined;
  if (wet?.ok && wet.value.surfacePresent && wet.value.surfaceLevelM > Math.hypot(...walker.atM) - here.radiusM - EARS_M) {
    return quiet('steps', 'wading has no sound law yet');
  }
  const strideS = Math.min(3, Math.max(0.2, Math.round(STRIDE_M / speed * 20) / 20));
  return heard([{
    address: `${here.address}/steps`, kind: 'animals', atM: placedM(here, up, Math.hypot(...walker.atM) - here.radiusM - EARS_M + 0.05), reachM: 60,
    make: { law: 'footstep', seed: byName(here.seed, 'part', `steps ${here.address}`), numbers: { weightKg: WALKER_KG, strideS }, ground: state, stuffs: { ground } },
    why: `your feet on ${what}, a step every ${strideS.toFixed(2)} s at ${speed.toFixed(1)} m/s`,
  }]);
}
