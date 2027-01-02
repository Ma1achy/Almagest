import { waterOn } from '../../../../core/physics/matter/weather/wet';
import { sayFault } from '../../../../universe/address/faces';
import { scale, unit } from '../../../../core/math/vec';
import { byName } from '../../../../core/random/chain';
import { AS_IT_LIES } from '../../../simulate/matter/surface/solid';
import { WALKER_KG } from '../../../../core/physics/dynamics/stride';
import { matterAt } from '../contact-world';
import { heard, heightOf, placedM, quiet, type Around, type Layer } from '../here';

// source: PRIOR: a person's stride at a walk.
const STRIDE_M = 0.75;
const STILL_MPS = 0.2, EARS_M = 1.7, DOWN_M = 6;

export function stepLayer(here: Around): Layer {
  const { walker, contact, waters } = here, speed = walker.speedMps;
  if (speed < STILL_MPS) return quiet('steps', 'nobody is walking');
  if (!contact.ok) return quiet('steps', sayFault(contact.error));
  const up = unit(walker.atM), hit = contact.value.sweepBody(walker.atM, scale(up, -DOWN_M), { r: 0, tall: 0, up, massKg: WALKER_KG });
  if (!hit.ok) return quiet('steps', sayFault(hit.error));
  if (!hit.value) return quiet('steps', 'there is nothing under the feet');
  const { stuff, stuffId, what, atM } = hit.value;
  const matter = matterAt(here.substances, heightOf(here, atM), atM, stuffId, stuff);
  if (!matter.ok) return quiet('steps', sayFault(matter.error));
  const state = { ...AS_IT_LIES, wet: matter.value.wet };
  let ground = matter.value.row;
  if (stuff === undefined && here.substances.ok) {
    const at = here.substances.value.at({ direction: up, cellM: 1, heightM: heightOf(here, atM) });
    if (!at.ok) return quiet('steps', sayFault(at.error));
    ground = at.value.recipe;
    state.wet = at.value.wet;
  }
  const wet = waters.ok ? waterOn(waters.value, { direction: up, cellM: 1 }) : undefined;
  if (wet?.ok && wet.value && !(wet.value.iceCarriesKg >= WALKER_KG) && wet.value.surfaceLevelM > heightOf(here, walker.atM) - EARS_M) {
    return quiet('steps', 'wading has no sound law yet');
  }
  const strideS = Math.min(3, Math.max(0.2, Math.round(STRIDE_M / speed * 20) / 20));
  return heard([{
    address: `${here.address}/steps`, kind: 'animals', atM: placedM(here, up, heightOf(here, walker.atM) - EARS_M + 0.05), reachM: 60,
    make: { law: 'footstep', seed: byName(here.seed, 'part', `steps ${here.address}`), numbers: { weightKg: WALKER_KG, strideS }, ground: state, stuffs: { ground } },
    why: `your feet on ${what}, a step every ${strideS.toFixed(2)} s at ${speed.toFixed(1)} m/s`,
  }]);
}
