import { clamp, dot, len, scale, sub, unit } from '../../core/math/vec';
import { failed, succeeded } from '../../core/result';
import { bandsOf, BAND_HZ } from '../../makers/shared/sound/wave/bands';
import type { Answer, Face, Faces, Spot, Take } from '../../universe/address/faces';
import { atPlace } from '../run/fields/addressed';
import { solidOf } from '../simulate/matter/surface/solid';
import type { Contact } from '../simulate/solid/gives';
import type { Echo, Sound, SoundHit, SoundRay } from './gives';
import { localMedium } from './local-medium';
import { keeps } from './medium';
import { waterSources } from './water-sources';
import { surfaceOf, thrownBack } from './room/surface';
import { openAround } from './around/open';

function rayFrom(contact: Answer<Contact>, asked: SoundRay): Answer<SoundHit | null> {
  const { fromM, direction, reachM, cellM } = asked;
  if (!fromM.every(Number.isFinite) || !direction.every(Number.isFinite) || !(len(direction) > 0) ||
      !Number.isFinite(reachM) || !(reachM > 0) || !Number.isFinite(cellM) || !(cellM > 0)) {
    return failed({ kind: 'outside-law', law: 'sound ray', says: 'Give a finite origin, a nonzero direction, a positive reach and a positive cell size.' });
  }
  if (!contact.ok) return contact;
  const hit = contact.value.sweep(fromM, scale(unit(direction), reachM), 0);
  if (!hit.ok) return hit;
  if (!hit.value) return succeeded(null);
  return succeeded({ ...hit.value, distanceM: len(sub(hit.value.atM, fromM)) });
}

function reflecting(materials: Awaited<ReturnType<Faces['substances']['of']>>, hit: SoundHit) {
  if (typeof hit.stuff === 'object') return succeeded(surfaceOf(solidOf(hit.stuff)));
  if (!materials.ok) return materials;
  const row = materials.value.material(hit.stuffId);
  return row.ok ? succeeded(surfaceOf(solidOf(row.value))) : row;
}

export function openSound(take: Take, seed: number): Face<Sound> {
  return {
    async of(asked) {
      const [contact, weather, waters, happenings, materials] = await Promise.all([
        atPlace(take, 'contact', asked), atPlace(take, 'weather', asked), atPlace(take, 'waters', asked),
        atPlace(take, 'happenings', asked), atPlace(take, 'substances', asked),
      ]);
      const ray = (query: SoundRay) => rayFrom(contact, query);
      const medium = (spot: Spot) => localMedium(waters, weather, spot);
      const echo = (query: SoundRay, heightM: number): Answer<Echo | null> => {
        const hit = ray(query);
        if (!hit.ok) return hit;
        if (!hit.value) return succeeded(null);
        const air = medium({ direction: unit(query.fromM), heightM, cellM: query.cellM });
        if (!air.ok) return air;
        if (!air.value) return succeeded(null);
        const material = reflecting(materials, hit.value);
        if (!material.ok) return material;
        const { value: wave } = air, distanceM = hit.value.distanceM;
        const cosine = clamp(-dot(unit(query.direction), hit.value.normal), 0, 1);
        const roundTripM = 2 * distanceM;
        return succeeded({ hit: hit.value, delayS: roundTripM / wave.soundMps,
          returnedByBand: bandsOf(band => thrownBack(wave, material.value, BAND_HZ[band]!, cosine) * keeps(wave, band, roundTripM)) });
      };
      return succeeded({
        world: failed({ kind: 'part-not-in-yet', what: 'contact rays and media for the acoustics solver' }),
        ray, echo, medium,
        watersAt: spot => {
          if (!waters.ok) return waters;
          const water = waters.value.at(spot);
          return water.ok ? succeeded(water.value.sound) : water;
        },
        happenings: (span, kind) => happenings.ok ? happenings.value.between(span, kind) : happenings,
        sources: (spot, reachM, most) => waterSources(waters, ray, asked, seed, spot, reachM, most),
        around: walker => openAround(take, seed, asked, walker),
      });
    },
  };
}
