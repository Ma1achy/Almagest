import type { Lamp } from '../ours';
import { failed, succeeded } from '../../core/result';
import type { Answer } from '../../universe/address/faces';
import type { Night } from './night';

export type SkyModel = (view: {
  readonly sun?: Lamp;
  readonly moon?: Lamp;
  readonly pressurePa: number;
  readonly heightM: number;
  readonly haze: number;
}) => Night;

export function worldNight(lamps: readonly Lamp[], pressurePa: number, heightM: number, haze: number, model?: SkyModel): Answer<Night> {
  if (!model) {
    const atmosphere = pressurePa > 0 ? ', atmospheric column, sky scattering and airglow' : '';
    return failed({ kind: 'part-not-in-yet', what: `galactic background and belt scattering${atmosphere}` });
  }
  const sunScore = (lamp: Lamp) => lamp.v - Math.max(-9, lamp.altDeg) * .5;
  let sun: Lamp | undefined;
  let moon: Lamp | undefined;
  for (const lamp of lamps) {
    if (lamp.sun) {
      if (!sun || sunScore(lamp) < sunScore(sun)) sun = lamp;
    } else if (lamp.altDeg > -.8 && (!moon || lamp.v < moon.v)) moon = lamp;
  }
  return succeeded(model({ sun, moon, pressurePa, heightM, haze }));
}
