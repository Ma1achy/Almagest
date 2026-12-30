import type { PlaceWeb } from '../../../../../makers/life/biospheres';
import type { CensusEntry } from '../form';
import { greenEntries } from './coats';
import { floorOf } from './floor';
import { fruitingEntries } from './fruiting';
import { herbEntries } from './herbs';

export function groundEntries(web: PlaceWeb, yearPhase: number): CensusEntry[] {
  const at = floorOf(web, yearPhase);
  if (!at) return [];
  const earthLine = web.species.some(s => s.record.origin !== 'imagined' && s.record.baseDesign.source.startsWith('earth'));
  if (!earthLine) return [];
  const landPlants = web.stage === 'forest' || web.stage === 'complex';
  if (web.stage === 'lifeless') return [];
  const coats = greenEntries(at).filter(e => landPlants || e.form.group === 'microbe' || web.stage === 'reef' && e.form.group === 'seaweed');
  return landPlants ? [...herbEntries(at, new Set(web.species.map(x => x.record.baseDesign.originalName))), ...coats, ...fruitingEntries(at, web)] : coats;
}
