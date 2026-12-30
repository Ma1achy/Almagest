import { succeeded } from '../../../core/result';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import type { StarLifeFace } from './face';

type CoverSample = (site: { readonly point: { readonly dir?: Vec3 } }) => number;

async function starLifeFieldSampler(
  asked: PlaceAsked,
  take: Take,
  project: (face: StarLifeFace) => CoverSample,
): Promise<Answer<CoverSample>> {
  const living = await take('star-life');
  if (!living.ok) return living;
  const answer = await living.value.of(asked);
  if (!answer.ok) return answer;
  return succeeded(project(answer.value));
}

const starLifeField = {
  cost: 'one outbreak history per star',
  state: 'used',
  source: 'star-life face',
  reads: [] as const,
  faces: ['star-life'] as const,
} as const;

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
  ...starLifeField,
  from: (asked: PlaceAsked, take: Take): Promise<Answer<CoverSample>> =>
    starLifeFieldSampler(asked, take, face => site => 100 * (site.point.dir ? face.coverAt(site.point.dir) : face.coverMean)),
}, {
  id: 'star-life.petrova',
  name: 'Petrova 25.984 um drive power',
  scale: 'star',
  family: 'generation',
  unit: 'W',
  range: 'sample',
  colour: 'powers of ten',
  shape: 'sun',
  finest: 'system arc',
  ...starLifeField,
  from: (asked: PlaceAsked, take: Take): Promise<Answer<CoverSample>> =>
    starLifeFieldSampler(asked, take, face => {
      const totalW = face.arc.petrovaPowerOutW + face.arc.petrovaPowerBackW;
      return () => totalW;
    }),
}] as const;
