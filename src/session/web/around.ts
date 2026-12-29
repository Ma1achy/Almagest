import { broken, failed, succeeded } from '../../core/result';
import type { Answer, Face } from '../../universe/address/faces';
import { spacing, TIDE } from '../../universe/address/field';
import { seenAt } from '../../universe/ages/seen';
import { addressRow, mpcOf, placeOf } from '../../universe/catalogue';
import type { Vec3 } from '../../universe/interface';
import { COSMOLOGY } from '../../universe/time/epochs';
import { nowAt } from '../../universe/time/now';
import type { WebAround, WebRequest } from '../../universe/web/gives';
import { observation, outsideTime } from './observation';

export function webFace(request: WebRequest): Face<WebAround> {
  const observe = observation(request);
  return {
    async of(asked) {
      const found = observe(asked);
      if (!found.ok) return found;
      const { sky, eye, now } = found.value;
      const clock = { origin: eye.place, etaNow: now.eta, s: eye.mode === 'everywhere' ? 0 : 1 };
      return succeeded({
        overdensity(atMpc: Vec3, cellMpc: number): Answer<number> {
          if (cellMpc !== spacing(TIDE)) return failed({ kind: 'part-not-in-yet', what: 'Matter density away from the tide scale' });
          const seen = seenAt(placeOf(atMpc), eye);
          if (!seen.ok) return outsideTime(seen.error);
          const epoch = nowAt(request.how, seen.value);
          if (!epoch.ok) return outsideTime(epoch.error);
          return succeeded(sky.densityAt(atMpc, COSMOLOGY.growth(epoch.value.a)) - 1);
        },
        flowKmS: (): Answer<Vec3> => failed({ kind: 'part-not-in-yet', what: 'Velocity of matter between galaxies' }),
        galaxies(middleMpc: Vec3, radiusMpc: number, most: number) {
          const rows = sky.around(placeOf(middleMpc), radiusMpc, clock);
          return Array.from({ length: Math.min(most, rows.count) }, (_, i) => {
            const address = addressRow(rows, i);
            const found = sky.recordNow(address, rows.eta[i]!);
            if (!found.ok) broken('A catalogue row has a record at its own epoch. ' + found.error.message);
            const { galaxy, place } = found.value;
            return { address, atMpc: mpcOf(place), haloMassSun: galaxy.halo, starMassSun: galaxy.stars };
          });
        },
      });
    },
  };
}
