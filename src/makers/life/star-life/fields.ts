import { succeeded } from '../../../core/result';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';

type CoverSample = (site: { readonly point: { readonly dir?: Vec3 } }) => number;

export const starLifeFields = [{
  id: 'star-life.cover',
  name: 'Astrophage cover',
  scale: 'star',
  family: 'generation',
  unit: '% of surface',
  range: [0, 100],
  colour: 'linear',
  shape: 'sun',
  finest: 'surface direction',
  cost: 'one outbreak history per star',
  state: 'used',
  source: 'star-life face',
  reads: [] as const,
  faces: ['star-life'] as const,
  async from(asked: PlaceAsked, take: Take): Promise<Answer<CoverSample>> {
    const living = await take('star-life');
    if (!living.ok) return living;
    const answer = await living.value.of(asked);
    if (!answer.ok) return answer;
    return succeeded(site => 100 * (site.point.dir ? answer.value.coverAt(site.point.dir) : answer.value.coverMean));
  },
}] as const;
