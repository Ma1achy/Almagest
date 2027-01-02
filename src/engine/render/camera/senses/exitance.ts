import { unit } from '../../../../core/math/vec';
import { lightSpeedMS } from '../../../../core/physics/constants';
import { TWELVE_BANDS } from '../../../../core/physics/light/spectrum/bands';
import { failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { LightOf } from '../../../../makers/shared/light/gives';
import type { SoundHit } from '../../../sound/gives';
import type { Sensed } from './gives';

const infrared = TWELVE_BANDS.find(band => band.id === 'mid-ir')!;

export function exitanceAt(light: Answer<LightOf>, hit: SoundHit, heightM: number, cellM: number): Answer<Sensed> {
  if (!light.ok) return light;
  const local = light.value.at({ direction: unit(hit.atM), heightM, cellM });
  if (!local.ok) return local;
  const emission = local.value.gives(infrared);
  if (!emission.ok) return emission;
  const { areaM2, parts } = emission.value;
  if (!(areaM2 > 0) || !parts.some(part => part.temperatureK !== undefined)) {
    return failed({ kind: 'part-not-in-yet', what: `thermal emission of ${hit.what}` });
  }
  const watts = parts.reduce((sum, part) => part.temperatureK !== undefined ? sum + part.watts : sum, 0);
  return succeeded({ atM: hit.atM, what: hit.what, value: watts / areaM2, unit: 'W/m²', delayS: hit.distanceM / lightSpeedMS });
}
