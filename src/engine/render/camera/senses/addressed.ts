import { len } from '../../../../core/math/vec';
import { lightSpeedMS } from '../../../../core/physics/constants';
import { succeeded, unhandled } from '../../../../core/result';
import type { Answer, Face, Take } from '../../../../universe/address/faces';
import { atPlace } from '../../../run/fields/addressed';
import { contactRay } from '../../../run/fields/contact-ray';
import type { Senses } from './gives';
import { exitanceAt } from './exitance';
import { pictureOf, type View } from './picture';

export function openSenses(take: Take): Face<Senses> {
  return { async of(asked) {
    const contactAt = keepAnswer(() => atPlace(take, 'contact', asked));
    const soundAt = keepAnswer(() => atPlace(take, 'sound', asked));
    const lightAt = keepAnswer(() => atPlace(take, 'light', asked));
    const along: Senses['along'] = async (sense, fromM, direction, { reachM, cellM, heightM }) => {
      const ray = { fromM, direction, reachM, cellM };
      switch (sense) {
        case 'echo': {
          const sound = await soundAt();
          if (!sound.ok) return sound;
          const echo = sound.value.echo(ray, heightM);
          if (!echo.ok) return echo;
          if (!echo.value) return succeeded(null);
          const { hit, delayS, returnedByBand } = echo.value;
          return succeeded({ atM: hit.atM, what: hit.what, value: Math.max(...returnedByBand), unit: 'share', delayS, returnedByBand });
        }
        case 'laser':
        case 'warmth': {
          const hit = contactRay(sense + ' ray', await contactAt(), ray);
          if (!hit.ok) return hit;
          if (!hit.value) return succeeded(null);
          const { atM, what, distanceM } = hit.value;
          return sense === 'laser' ? succeeded({ atM, what, value: distanceM, unit: 'm', delayS: 2 * distanceM / lightSpeedMS })
            : exitanceAt(await lightAt(), hit.value, heightM + len(atM) - len(fromM), cellM);
        }
        default: return unhandled(sense);
      }
    };
    return succeeded({ along, async picture(view: View) {
      const [sound, light] = await Promise.all([soundAt(), lightAt()]);
      return sound.ok ? pictureOf(sound.value, light, view) : sound;
    } });
  } };
}

function keepAnswer<T>(read: () => Promise<Answer<T>>): () => Promise<Answer<T>> {
  let pending: Promise<Answer<T>> | undefined;
  return () => pending ??= read().then(answer => {
    if (!answer.ok) pending = undefined;
    return answer;
  });
}
