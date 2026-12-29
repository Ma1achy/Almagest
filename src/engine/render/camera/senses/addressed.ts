import { unit, len } from '../../../../core/math/vec';
import { lightSpeedMS } from '../../../../core/physics/constants';
import { TWELVE_BANDS } from '../../../../core/physics/light/spectrum/bands';
import { failed, succeeded, unhandled } from '../../../../core/result';
import type { Answer, Face, Take } from '../../../../universe/address/faces';
import { atPlace } from '../../../run/fields/addressed';
import type { LightOf } from '../../../../makers/shared/light/gives';
import type { SoundHit } from '../../../sound/gives';
import type { Sensed, Senses } from './gives';

const infrared = TWELVE_BANDS.find(band => band.id === 'mid-ir')!;

function surfaceExitance(light: Answer<LightOf>, hit: SoundHit, heightM: number, cellM: number): Answer<Sensed> {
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

export function openSenses(take: Take): Face<Senses> {
  return { async of(asked) {
    const [sound, light] = await Promise.all([atPlace(take, 'sound', asked), atPlace(take, 'light', asked)]);
    if (!sound.ok) return sound;
    const along: Senses['along'] = (sense, fromM, direction, { reachM, cellM, heightM }) => {
      const ray = { fromM, direction, reachM, cellM };
      switch (sense) {
        case 'echo': {
          const echo = sound.value.echo(ray, heightM);
          if (!echo.ok) return echo;
          if (!echo.value) return succeeded(null);
          const { hit, delayS, returnedByBand } = echo.value;
          return succeeded({ atM: hit.atM, what: hit.what, value: Math.max(...returnedByBand), unit: 'share', delayS, returnedByBand });
        }
        case 'laser':
        case 'warmth': {
          const hit = sound.value.ray(ray);
          if (!hit.ok) return hit;
          if (!hit.value) return succeeded(null);
          const { atM, what, distanceM } = hit.value;
          return sense === 'laser' ? succeeded({ atM, what, value: distanceM, unit: 'm', delayS: 2 * distanceM / lightSpeedMS })
            : surfaceExitance(light, hit.value, heightM + len(atM) - len(fromM), cellM);
        }
        default: return unhandled(sense);
      }
    };
    return succeeded({ along });
  } };
}
