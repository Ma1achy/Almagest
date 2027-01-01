import { add, scale, type Vector3 } from '../../../core/math/vec';
import { perMicron } from '../../../core/physics/light/planck';
import { skyBandsUm } from '../../../engine/render/light/sky/bands';
import type { Flame } from '../../../engine/render/volume/clouds/live';
import { glowAt } from '../../../makers/built/made/bright';
import { glowK, type Plume } from '../../../makers/built/made/plumes/plume';

export function flameOf(plume: Plume): Flame | undefined {
  const { at, dir, litM, allM, klm } = plume;
  if (!(klm > 0 && litM > 0)) return;
  const glow = glowAt(klm / (4 * Math.PI), glowK(plume));
  // source: ESTIMATE, a plume shines evenly along its bright part, whose middle is where the maker found the middle of its light
  return { fromM: [...at], toM: add(at, scale(dir, 2 * litM)) as Vector3, radiusM: allM, wSrUm: skyBandsUm.map(um => glow(um) / perMicron(um)) };
}
