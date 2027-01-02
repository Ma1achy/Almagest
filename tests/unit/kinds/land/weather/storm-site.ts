import { across, add, cross, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import type { StormRecord } from '../../../../../src/makers/land/weather';
import type { Take } from '../../../../../src/universe/address/faces';
import type { Moment } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';

export function* stormDirections(storm: StormRecord, radiusM: number): Iterable<Vector3> {
  const centre = storm.centerDir, east = across(centre), north = cross(centre, east);
  yield centre;
  for (const share of [1 / 8, 1 / 4, 1 / 2, 3 / 4, 1]) {
    const offset = share * storm.radiusM / radiusM;
    for (let bearing = 0; bearing < 16; bearing++) {
      const angle = bearing * Math.PI / 8;
      yield unit(add(add(centre, east, offset * Math.cos(angle)), north, offset * Math.sin(angle)));
    }
  }
}

export async function* stormSamples(take: Take, address: string, moments: readonly Moment[]) {
  for (const moment of moments) {
    const weather = valueOf(await atPlace(take, 'weather', { address, moment }));
    for (const storm of weather.storms ?? []) {
      const centre = valueOf(weather.at({ direction: storm.centerDir, cellM: 32, heightM: 0 }, 'sustained'));
      for (const direction of stormDirections(storm, centre.radiusM)) {
        const sample = valueOf(weather.at({ direction, cellM: 32, heightM: 0 }, 'sustained'));
        if (sample.nearestStorm?.id === storm.id && sample.sky.storm.intensity > 0) yield { moment, direction, sample, storm };
      }
    }
  }
}
