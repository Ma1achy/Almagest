import { waterOn } from '../../core/physics/matter/weather/wet';
import { failed, succeeded } from '../../core/result';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import { atPlace } from '../run/fields/addressed';

export const soundFields = [{
  id: 'planet.surfSound', name: 'Breaking water heard', unit: 'W/m²', scale: 'planet', shape: 'globe', family: 'physics',
  range: 'sample', colour: 'powers of ten', state: 'used', finest: 'one water reading', cost: 'one water reading for each sample',
  source: 'The acoustic power of breaking waves and running streams that the water system gives', reads: [] as string[], faces: ['waters'],
  async from(asked: PlaceAsked, take: Take): Promise<Answer<(site: { readonly point: { readonly dir?: readonly [number, number, number] } }) => number | undefined>> {
    const waters = await atPlace(take, 'waters', asked);
    if (!waters.ok) return waters;
    if (!waters.value.at) return failed({ kind: 'part-not-in-yet', what: 'water readings' });
    return succeeded(({ point }) => {
      if (!point.dir) return undefined;
      const read = waterOn(waters.value, { direction: [...point.dir], cellM: 100 });
      if (!read.ok || !read.value) return undefined;
      return read.value.sound.surfAcousticPowerWm2 + read.value.sound.streamTurbulencePowerWm2;
    });
  },
}] as const;
