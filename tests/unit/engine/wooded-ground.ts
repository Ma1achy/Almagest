import { direction, finestLevel } from '../../../src/core/cube';
import type { NearGround } from '../../../src/engine/place';
import { groundHeight, world } from '../../../src/kinds/planet/land/relief';
import { filmGround } from './film-ground';

export function woodedGround() {
  const { ground, note } = filmGround(), up = direction(2, -0.096, -0.608), highM = groundHeight(world(ground.land!, ground.radiusM), finestLevel(ground.radiusM))(up);
  const wooded: NearGround = { ...ground, highM: Math.round(highM), eyeM: up.map(x => x * (ground.radiusM + highM + 1.7)) as NearGround['eyeM'] };
  return { ground: wooded, note };
}
