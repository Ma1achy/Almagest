import { BoundedMap } from '../../../core/memory/cache';
import type { Clouds } from '../../../engine/render/volume/clouds/gives';
import { VT_INTERIOR } from '../../../universe/web/lattice';
import { byName } from '../../../core/random/chain';
import { failed, succeeded } from '../../../core/result';
import { atPlace } from '../../../engine/run/fields/addressed';
import type { Answer, Faces, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { openParcels } from './columns/parcels';
import { openColumn } from './columns/profile';
import { cloudBrick } from './columns/brick';

export function cloudsFrom(take: Take, seed: number, grow = false): Faces['clouds'] {
  return { async of(asked): Promise<Answer<Clouds>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for clouds' });
    const { galaxy, star, body } = parts.value;
    const address = placeKey({ galaxy, star, body });
    const weather = await atPlace(take, 'weather', asked);
    if (!weather.ok) return weather;
    const maker = grow ? await openParcels() : undefined;
    if (maker && !maker.ok) return maker;
    const read = maker?.value;
    const waters = await atPlace(take, 'waters', asked);
    const crust = await atPlace(take, 'crust', asked);
    const light = await atPlace(take, 'light', asked);
    const bodySeed = byName(seed, 'body', address);
    // source: one brick of column references per dated atmosphere, including slant paths.
    const columns = new BoundedMap<string, ReturnType<Clouds['column']>>(VT_INTERIOR ** 3);
    const column: Clouds['column'] = spot => {
      const key = [...spot.direction, spot.cellM].join('/');
      return columns.getOrMake(key, () => openColumn(weather.value, waters, light, bodySeed, spot, column, read));
    };
    return succeeded({
      column,
      brick(box, cellM) {
        if (box.radiusM === undefined && !crust.ok) return crust;
        const radiusM = box.radiusM ?? (crust.ok ? crust.value.surface?.radiusM : undefined);
        if (box.giant) return cloudBrick(weather.value, bodySeed, { ...box, radiusM }, cellM, undefined, read);
        if (!waters.ok) return waters;
        return cloudBrick(weather.value, bodySeed, { ...box, radiusM }, cellM, waters.value, read);
      },
    });
  } };
}
