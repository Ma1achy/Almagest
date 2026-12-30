import { growthByMonth, type PlaceWeb } from '../biospheres/web';

export interface Wandering { readonly speciesId: string; readonly byMonth: readonly (readonly number[])[] }

export function wanderingAcross(webs: readonly PlaceWeb[]): Wandering[] {
  const ids = [...new Set(webs.flatMap(w => w.species.filter(s => s.record.ways.seasonal === 'migratory').map(s => s.record.id)))].sort();
  return ids.map(speciesId => {
    const here = webs.map(web => {
      const found = web.species.find(s => s.record.id === speciesId), face = web.place.dry ?? web.place.wet ?? web.place.fresh;
      return { count: found?.densityPerKm2 ?? 0, food: found && face ? growthByMonth(face) : Array.from({ length: 12 }, () => 0) };
    });
    const total = here.reduce((a, p) => a + p.count, 0);
    const byMonth = Array.from({ length: 12 }, (_, m) => {
      const pull = here.map(p => p.count * p.food[m]! * p.food[m]!), all = pull.reduce((a, x) => a + x, 0);
      return pull.map((x, i) => all > 0 ? total * x / all : here[i]!.count);
    });
    return { speciesId, byMonth };
  });
}
