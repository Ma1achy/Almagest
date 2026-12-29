import { len } from '../../../../core/math/vec';
import { lightSpeedMS } from '../../../../core/physics/constants';
import { succeeded, unhandled } from '../../../../core/result';
import type { Face, Take } from '../../../../universe/address/faces';
import { atPlace } from '../../../run/fields/addressed';
import type { Senses } from './gives';
import { exitanceAt } from './exitance';
import { pictureOf, type View } from './picture';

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
            : exitanceAt(light, hit.value, heightM + len(atM) - len(fromM), cellM);
        }
        default: return unhandled(sense);
      }
    };
    return succeeded({ along, picture: (view: View) => pictureOf(sound.value, light, view) });
  } };
}
