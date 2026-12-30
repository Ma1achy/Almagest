import { succeeded } from '../../../../core/result';
import type { Answer, PlaceAsked, Spot, Take } from '../../../../universe/address/faces';
import type { Regrowth } from './gives';

export async function recolonisation(take: Take, world: PlaceAsked, spot: Spot): Promise<Answer<Regrowth>> {
  const face = await take('life');
  if (!face.ok) return face;
  const life = await face.value.of(world);
  if (!life.ok) return life;
  const web = life.value.web(spot);
  if (!web.ok) return web;
  const { cover, species } = web.value;
  return succeeded({
    coverShare: cover.share, heightM: cover.heightM,
    producers: species.filter(({ record, densityPerM2 }) => record.role === 'producer' && densityPerM2 > 0)
      .map(({ record, densityPerM2 }) => ({ id: record.id, densityPerM2 })),
  });
}
