import type { PlaceWeb } from './web';

export interface Difference { readonly speciesId: string; readonly name: string; readonly before: number; readonly after: number; readonly steps: number; readonly afterYr: number; readonly why: string }

// source: PRIOR, numbers follow a change over some three generations at each step of the web
const GENERATIONS = 3;

function stepsFrom(start: ReadonlySet<string>, webs: readonly PlaceWeb[]): Map<string, { steps: number; years: number; through: string }> {
  const seen = new Map([...start].map(id => [id, { steps: 0, years: 0, through: id }])), life = new Map(webs.flatMap(w => w.species.map(s => [s.record.id, s.record.body.generationYr.value * GENERATIONS] as const)));
  const next = new Map<string, Set<string>>();
  const link = (a: string, b: string) => { const l = next.get(a) ?? new Set<string>(); l.add(b); next.set(a, l); };
  for (const web of webs) for (const { eaterId, foodId } of web.meals) { link(eaterId, foodId); link(foodId, eaterId); }
  const queue = [...start];
  for (let at = 0; at < queue.length; at++) {
    const from = seen.get(queue[at]!)!;
    for (const id of [...next.get(queue[at]!) ?? []].sort()) if (!seen.has(id)) { seen.set(id, { steps: from.steps + 1, years: from.years + (life.get(id) ?? 1), through: queue[at]! }); queue.push(id); }
  }
  return seen;
}

export function differences(before: PlaceWeb, after: PlaceWeb, changed: ReadonlySet<string>): Difference[] {
  const was = new Map(before.species.map(s => [s.record.id, s])), is = new Map(after.species.map(s => [s.record.id, s])), steps = stepsFrom(changed, [before, after]);
  const name = (id: string) => (was.get(id) ?? is.get(id))?.record.name ?? id;
  return [...new Set([...was.keys(), ...is.keys()])].flatMap((speciesId): Difference[] => {
    const a = was.get(speciesId)?.densityPerKm2 ?? 0, b = is.get(speciesId)?.densityPerKm2 ?? 0;
    if (a === b) return [];
    const path = steps.get(speciesId) ?? { steps: Infinity, years: 0, through: speciesId };
    const why = changed.has(speciesId) ? `${name(speciesId)} was changed itself` : path.steps === Infinity ? `${name(speciesId)} shares light, room or dead matter with it` : `${name(speciesId)} ${b > a ? 'gains' : 'loses'} through ${name(path.through)}`;
    return [{ speciesId, name: name(speciesId), before: a, after: b, steps: path.steps, afterYr: path.years, why }];
  }).sort((x, y) => Math.abs(Math.log((y.after + 1e-6) / (y.before + 1e-6))) - Math.abs(Math.log((x.after + 1e-6) / (x.before + 1e-6))) || (x.speciesId < y.speciesId ? -1 : 1));
}

export const settledShare = (difference: Difference, sinceYr: number): number => sinceYr <= 0 ? 0 : difference.afterYr <= 0 ? 1 : 1 - Math.exp(-sinceYr / difference.afterYr);
