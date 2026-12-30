import { texelM } from '../../../../core/math/geometry/cube';
import { succeeded } from '../../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../../universe/address/faces';
import { atPlace } from '../../../run/fields/addressed';
import { surfaceFault } from '../../../simulate/matter/surface/fault';

interface Site {
  body(): { radius: number } | undefined | null;
  point: { dir?: [number, number, number]; groundLevel?: number };
}

export const transportField = {
  id: 'ground.transportLength', name: 'Transport length', unit: 'm', scale: 'ground', shape: 'ground',
  family: 'physics', range: 'sample', colour: 'powers of ten', finest: 'ground cell', cost: 'One material and light sample',
  state: 'used', source: 'Mean transport length of the green band by surface share', reads: ['within'], faces: ['within'],
  async from(asked: PlaceAsked, take: Take): Promise<Answer<(site: Site) => number | string | undefined>> {
    const opened = await atPlace(take, 'within', asked);
    if (!opened.ok) return opened;
    return succeeded(({ body, point }: Site) => {
      const world = body();
      if (!world || !point.dir || point.groundLevel === undefined) return;
      const sample = opened.value.at({ direction: point.dir, cellM: texelM(world.radius, point.groundLevel) });
      if (!sample.ok) return surfaceFault(sample.error);
      return sample.value.parts.reduce((sum, part) => sum + part.share * part.transportM[1], 0);
    });
  },
} as const;
