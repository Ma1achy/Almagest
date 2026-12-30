import type { Answer } from '../../../universe/address/faces';
import { failed, succeeded } from '../../../core/result';
import { livingPlanet } from '../../../makers/land/planet-sites/living/of-body';
import { wet } from '../../../makers/land/planet-sites/living/record';
import { tileForDirection, tileSpot } from '../../../universe/address/tile-spot';
import { bodyMatch } from '../../../universe/address/find';
import type { FindMatch, FindRequest } from '../../../universe/address/find';
import { placeKey, placeParts } from '../../../universe/address/place-key';

export function findWeather(ask: FindRequest, subject: 'clouds' | 'storms' | 'both' | 'wet') {
  return ask.systems(async (candidate): Promise<Answer<readonly FindMatch[]>> => {
    const { body, address, atPc } = candidate;
    if ((body.kind !== 'planet' && body.kind !== 'moon') || body.air <= 0) return succeeded([]);
    if (subject === 'wet' && (body.make !== 'sea' || !wet(livingPlanet(candidate.system, body)))) return succeeded([]);
    const weather = await ask.at('weather', candidate);
    if (!weather.ok) return weather;
    const storms = weather.value.storms ?? [];
    const parts = placeParts(address);
    if (!parts.ok) return failed({ kind: 'nothing-there', address, what: 'world address' });
    if (subject === 'storms') return succeeded(storms.map(storm => ({
      address: placeKey({ ...parts.value, ground: tileForDirection(storm.centerDir, body.radius, storm.radiusM), thing: `storm:${storm.id}` }),
      atPc, name: storm.name, radiusM: storm.radiusM, size: 'ground' as const,
      why: `${storm.name}, with peak winds of ${storm.peakWindMS.toPrecision(3)} m/s.`,
    })));
    if ((subject === 'both' || subject === 'wet') && !storms.length) return succeeded([]);
    for (let face = 0; face < 6; face++) {
      const spot = tileSpot({ face, level: 0, i: 0, j: 0 }, body.radius);
      if (!spot.ok) return spot;
      const read = weather.value.at(spot.value);
      if (!read.ok) return read;
      if (read.value.sky.cloudCoverTotal > 0) return succeeded([bodyMatch(candidate,
        `${read.value.sky.dominantCloudKind} covers ${(read.value.sky.cloudCoverTotal * 100).toPrecision(3)}% of the sampled sky${subject === 'wet' ? ', with liquid seas and active storms' : subject === 'both' ? ', and active storms are recorded' : ''}.`)]);
    }
    return succeeded([]);
  });
}
