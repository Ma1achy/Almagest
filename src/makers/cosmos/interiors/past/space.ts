import * as det from '../../../../core/math/det';
import { failed, succeeded, type Result } from '../../../../core/result';
import { momentFromDeltaGyr } from '../../../../universe/ages/cosmic-time';
import type { PastFault, Space, SpaceAt, SpaceThen } from './record';

// source: each date read through the faces reads the star anew, so the field and the wind are asked at two ages. A young star's wind falls
// as a power of its age (Wood et al. 2005 ApJ 628, L143), which a straight line between two logarithms follows.
export const YOUNG_GYR = 0.1;

export function spaceBetween(young: Space, today: Space, todayGyr: number): SpaceThen {
  const span = det.log(todayGyr / YOUNG_GYR);
  const power = (early: number, now: number, ageGyr: number) => early > 0 && now > 0
    ? early * det.pow(now / early, det.log(Math.max(ageGyr, YOUNG_GYR) / YOUNG_GYR) / span)
    : ageGyr < todayGyr ? early : now;
  return ageGyr => ({
    radiusM: ageGyr < todayGyr ? power(young.radiusM, today.radiusM, ageGyr) : today.radiusM,
    xuvLossKgS: today.xuvLossKgS, windLossKgS: power(young.windLossKgS, today.windLossKgS, ageGyr),
    fieldT: power(young.fieldT, today.fieldT, ageGyr), shield: ageGyr < todayGyr / 2 ? young.shield : today.shield,
  });
}

export async function spaceThrough(spaceAt: SpaceAt, todayGyr: number): Promise<Result<SpaceThen, PastFault>> {
  const today = await spaceAt(0n);
  if (!today.ok) return failed({ kind: 'face', fault: today.error });
  const now = today.value;
  if (!now || todayGyr <= 2 * YOUNG_GYR) return succeeded(() => now);
  const young = await spaceAt(momentFromDeltaGyr(YOUNG_GYR - todayGyr));
  if (!young.ok) return failed({ kind: 'face', fault: young.error });
  return succeeded(young.value ? spaceBetween(young.value, now, todayGyr) : () => now);
}
