import { Namer } from '../../../names/name';
import { catalogueAddress } from '../../../universe/catalogue/address';
import type { StarSystem } from '../../../universe/systems/record';

export interface SmallNames {
  body(id: string): string;
  belt(id: string): string;
  freeWorld(seed: number): string;
}

export function smallNames(seed: number, galaxy: string, system?: StarSystem): SmallNames {
  const namer = new Namer(null, seed), at = catalogueAddress(galaxy);
  const named = at.ok && system ? namer.bodyNames(at.value, { seed: system.spec.seed }, system) : undefined;
  return {
    body: id => named?.get(id) ?? system?.bodies.find(body => body.id === id)?.name ?? id,
    belt: id => {
      const belts = system?.belts ?? [], own = belts.find(belt => belt.id === id);
      if (!own) return id;
      return belts.filter(belt => belt.name === own.name).length > 1 ? `${own.name} ${own.id}` : own.name;
    },
    freeWorld: own => at.ok ? `Wanderer ${namer.starWord(at.value, { seed: own })}` : `Wanderer ${own}`,
  };
}

export const plain = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
export const beltBlockName = (belt: string, index: number) => `${belt} ${index + 1}`;
export const ringPieceName = (host: string, index: number) => `${host} ring ${index + 1}`;
