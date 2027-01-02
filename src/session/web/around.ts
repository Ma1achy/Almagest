import { broken, failed, succeeded } from '../../core/result';
import type { Answer, Face } from '../../universe/address/faces';
import { spacing, TIDE } from '../../universe/address/field';
import { COARSE_MAX_BAND, coarseWebField } from '../../universe/web/coarse-field';
import { seenAt } from '../../universe/ages/seen';
import { addressRow, mpcOf, placeOf } from '../../universe/catalogue';
import type { Vec3 } from '../../universe/interface';
import { recipeNow } from './recipe';
import type { FarEntries } from '../../universe/interface';
import type { GalaxyNear, WebAround, WebRequest } from '../../universe/web/gives';
import { webMasses } from './masses';
import { observation, outsideTime } from './observation';

export function webFace(request: WebRequest): Face<WebAround> {
  const observe = observation(request);
  return {
    async of(asked) {
      const found = observe(asked);
      if (!found.ok) return found;
      const { sky, eye, now } = found.value;
      const clock = { origin: eye.place, etaNow: now.eta, s: eye.mode === 'everywhere' ? 0 : 1 };
      const galaxiesOf = (rows: FarEntries, most = Infinity): GalaxyNear[] => Array.from({ length: Math.min(most, rows.count) }, (_, i) => {
        const address = addressRow(rows, i), row = sky.recordNow(address, rows.eta[i]!);
        if (!row.ok) broken('A catalogue row has a record at its own epoch. ' + row.error.message);
        const { galaxy, place } = row.value;
        return { address, atMpc: mpcOf(place), haloMassSun: galaxy.halo, starMassSun: galaxy.stars };
      });
      return succeeded({
        overdensity(atMpc: Vec3, cellMpc: number): Answer<number> {
          const tideMpc = spacing(TIDE);
          const coarseMinMpc = spacing(COARSE_MAX_BAND);
          if (cellMpc !== tideMpc && !(cellMpc >= coarseMinMpc)) return failed({ kind: 'part-not-in-yet', what: 'Matter density away from the tide or coarse web scales' });
          const seen = seenAt(placeOf(atMpc), eye);
          if (!seen.ok) return outsideTime(seen.error);
          const epoch = recipeNow(request.how, seen.value, false);
          if (!epoch.ok) return outsideTime(epoch.error);
          const growth = sky.cosmology.growth(epoch.value.a);
          if (cellMpc === tideMpc) return succeeded(sky.densityAt(atMpc, growth) - 1);
          return succeeded(coarseWebField(request.seed).sampleScale(atMpc, cellMpc, growth).delta);
        },
        flowKmS: (): Answer<Vec3> => failed({ kind: 'part-not-in-yet', what: 'Velocity of matter between galaxies' }),
        galaxies(middleMpc: Vec3, radiusMpc: number, most: number) {
          return galaxiesOf(sky.around(placeOf(middleMpc), radiusMpc, clock), most);
        },
        gravityMasses: webMasses((middleMpc, radiusMpc, leastHaloSuns) => galaxiesOf(sky.around(placeOf(middleMpc), radiusMpc, clock, leastHaloSuns))),
      });
    },
  };
}
