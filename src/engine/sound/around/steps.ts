import { len, scale, unit } from '../../../core/math/vec';
import { byName } from '../../../core/random/chain';
import { matterAt } from './contact-world';
import { heard, placedM, quiet, saidOf, type Around, type Layer } from './here';

// source: PRIOR: a person's stride at a walk, and a person's weight.
const STRIDE_M = 0.75, WALKER_KG = 70;
const STILL_MPS = 0.2, EARS_M = 1.7, DOWN_M = 6;

export function stepLayer(here: Around): Layer {
  const { walker, contact, waters } = here, speed = walker.speedMps;
  if (speed < STILL_MPS) return quiet('steps', 'nobody is walking');
  if (!contact.ok) return quiet('steps', saidOf(contact.error));
  const up = unit(walker.atM), hit = contact.value.sweep(walker.atM, scale(up, -DOWN_M), 0);
  if (!hit.ok) return quiet('steps', saidOf(hit.error));
  if (!hit.value) return quiet('steps', 'there is nothing under the feet');
  const { stuff, stuffId, what, atM } = hit.value;
  const matter = matterAt(here.substances, len(atM) - here.radiusM, atM, stuffId, stuff);
  if (!matter.ok) return quiet('steps', saidOf(matter.error));
  const ground = matter.value.row;
  const wet = waters.ok ? waters.value.at({ direction: up, cellM: 1 }) : undefined;
  if (wet?.ok && wet.value.surfacePresent && wet.value.surfaceLevelM > Math.hypot(...walker.atM) - here.radiusM - EARS_M) {
    return quiet('steps', 'wading has no sound law yet');
  }
  const strideS = Math.min(3, Math.max(0.2, Math.round(STRIDE_M / speed * 20) / 20));
  return heard([{
    address: `${here.address}/steps`, kind: 'animals', atM: placedM(here, up, Math.hypot(...walker.atM) - here.radiusM - EARS_M + 0.05), reachM: 60,
    make: { law: 'footstep', seed: byName(here.seed, 'part', `steps ${here.address}`), numbers: { weightKg: WALKER_KG, strideS }, stuffs: { ground } },
    why: `your feet on ${what}, a step every ${strideS.toFixed(2)} s at ${speed.toFixed(1)} m/s`,
  }]);
}
