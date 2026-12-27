import type { CladeNode, EraList } from './era-list';
import { evaluateNeeds, localVariation, reachability, homeRealm, type LocalVariant, type NeedEvaluation } from './habitat/niche';
import type { BarrierGraph } from './habitat/barriers';
import type { SpeciesRecord } from './record';
import type { PlaceWeb } from './web';
import type { LifeWorld } from './habitat/world';

interface PlaceWhy {
  readonly present: boolean;
  readonly needs: NeedEvaluation;
  readonly densityPerKm2: number;
  readonly variant: LocalVariant;
  readonly summary: string;
  readonly eats: readonly string[];
  readonly eatenBy: readonly string[];
  readonly lives: readonly string[];
}

export interface SpeciesFactSheet { readonly species: SpeciesRecord; readonly ancestry: readonly CladeNode[]; readonly relatives: readonly { readonly id: string; readonly name: string }[]; readonly atPlace: PlaceWhy }

function missed(species: SpeciesRecord, { outside, values }: NeedEvaluation): string {
  const axis = outside[0]!;
  if (axis === 'medium') return 'one of the media it lives in is out of its reach';
  const need = species.needs[axis], x = values[axis]!;
  return `${axis} ${x.toFixed(2)} ${need.unit}, it bears ${need.min.toFixed(2)} to ${need.max.toFixed(2)}`;
}

export function speciesFactSheet(world: LifeWorld, list: EraList, barriers: BarrierGraph, web: PlaceWeb, id: string): SpeciesFactSheet | undefined {
  const species = list.find(id);
  if (!species) return undefined;
  const region = homeRealm(species) === 'wet' ? web.seaRegion : web.region, found = web.species.find(s => s.record.id === id), reach = region && reachability(species, region, barriers, world.worldSeed);
  const needs = found?.needs ?? evaluateNeeds(species, web.place, species.role === 'producer' && species.body.heightM.value < 3 ? web.cover.understoryLight : undefined);
  const summary = found ? `Lives here, ${found.densityPerKm2.toPrecision(3)} on each km2. ${reach?.reason ?? 'Brought here'}. Held back most by ${needs.limiting}.`
    : !region || !reach ? 'Absent: no land or water of its kind here' : !reach.reaches ? `Absent: ${reach.reason}` : needs.outside.length ? `Absent: ${missed(species, needs)}` : 'Absent: too little food for it here';
  const byId = new Map(list.clades.map(c => [c.id, c])), ancestry: CladeNode[] = [];
  for (let at = byId.get(species.cladeId); at && !ancestry.includes(at); at = at.parentId ? byId.get(at.parentId) : undefined) ancestry.unshift(at);
  const others = region ? list.ofRegion(region).filter(k => k.species.id !== id && k.species.cladeId === species.cladeId).slice(0, 8).map(k => ({ id: k.species.id, name: k.species.name })) : [];
  return {
    species, ancestry, relatives: others,
    atPlace: {
      present: !!found, needs, densityPerKm2: found?.densityPerKm2 ?? 0, variant: found?.variant ?? localVariation(species, web.place, region, world.worldSeed), summary,
      eats: web.meals.filter(m => m.eaterId === id).map(m => m.why), eatenBy: web.meals.filter(m => m.foodId === id).map(m => m.why), lives: web.relations.filter(r => r.kind !== 'eats' && (r.fromId === id || r.toId === id)).map(r => r.why),
    },
  };
}
