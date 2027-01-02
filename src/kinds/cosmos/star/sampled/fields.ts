import { succeeded } from '../../../../core/result';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Answer, PlaceAsked, Take } from '../../../../universe/address/faces';

type Sampler = (site: { readonly point: { readonly dir?: Vec3 } }) => number | null;

// source: chosen here, a cell of the map is a degree of the star
const CELL_RADII = Math.PI / 180;

export const starFields = [{
  id: 'star.surfaceTemperature', name: 'Local surface temperature', scale: 'star', family: 'physics', unit: 'K', range: 'sample', colour: 'linear', shape: 'sun',
  finest: 'surface direction', cost: 'one field of one star', state: 'used', source: 'stars face', reads: [], faces: ['stars'],
  async from(asked: PlaceAsked, take: Take): Promise<Answer<Sampler>> {
    const stars = await take('stars');
    if (!stars.ok) return stars;
    const star = await stars.value.of(asked);
    if (!star.ok) return star;
    const radiusM = (star.value as { radiusM?: number }).radiusM ?? 0;
    return succeeded(site => {
      if (!site.point.dir) return null;
      const skin = star.value.skin({ direction: site.point.dir, cellM: CELL_RADII * radiusM });
      return skin.ok ? skin.value.temperatureK : null;
    });
  },
}] as const;
