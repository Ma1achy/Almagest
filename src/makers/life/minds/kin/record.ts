import type { PlaceSpecies } from '../../biospheres/web';
import { animalBaseId } from '../../fauna/cast/matching';
import { BASE_MIND_RECORDS } from '../bases';
import type { MindDiet, MindRecord } from '../record';

const dietOf = ({ record: { role, gut } }: PlaceSpecies): readonly MindDiet[] =>
  role === 'hunter' || gut.flesh > gut.plants ? ['hunt'] : gut.dead > gut.plants ? ['forage', 'graze'] : ['graze', 'forage'];

export function kinOf(species: PlaceSpecies): MindRecord | undefined {
  const { record } = species, exact = animalBaseId(record.baseDesign.originalName);
  const known = BASE_MIND_RECORDS.find(({ baseId }) => baseId === exact);
  if (known) return record.origin === 'imagined' && known.category !== 'imagined' ? undefined : known;
  const diets = dietOf(species), kg = Math.log(record.body.massKg.value);
  if (record.media.feeds.water + record.media.feeds.air > 0.5) return undefined;
  const kin = BASE_MIND_RECORDS.filter(({ category }) => category === 'animal');
  const far = (base: MindRecord) => Math.abs(Math.log(base.body.massKg) - kg) + 4 * Math.max(0, diets.indexOf(base.needs.diet) < 0 ? diets.length : diets.indexOf(base.needs.diet));
  return kin.reduce<MindRecord | undefined>((best, base) => !best || far(base) < far(best) ? base : best, undefined);
}
