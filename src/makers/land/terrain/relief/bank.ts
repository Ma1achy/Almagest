import { BoundedMap } from '../../../../core/memory/cache';
import { CYCLE } from './beds';
import { mix, shown, smooth } from '../noise';
import { Profile } from './profile';

const banks = new BoundedMap<number, Profile>(16);

export function bankRiseM(seed: number, riseM: number, cellM: number): number {
  if (riseM <= 0) return riseM;
  const profile = banks.getOrMake(seed, () => new Profile(seed, CYCLE / 2));
  const fraction = riseM / profile.top;
  if (fraction >= 1) return riseM;
  const distanceM = fraction * profile.width;
  const edge = smooth(0, 0.2, fraction) * smooth(1, 0.8, fraction);
  const visible = shown(profile.width, cellM);
  return mix(riseM, profile.at(distanceM, cellM), visible * edge);
}
