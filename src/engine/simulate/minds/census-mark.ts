import { failed, succeeded } from '../../../core/result';
import type { AnimalInventory } from '../../../makers/life/minds/inventory';
import type { Answer } from '../../../universe/address/faces';

export interface CensusMark {
  readonly inventory: AnimalInventory;
  readonly represented: number;
  readonly heightM: number;
  readonly figureRiseM: number;
}

export function censusMarkFacts({ inventory, represented }: CensusMark) {
  const { groups, ...tile } = inventory;
  return { ...tile, represented, groups: groups.map(({ address, groupIndex, count, population }) => ({ address, groupIndex, count, population })) };
}

export function censusMark(inventory: AnimalInventory): Answer<Omit<CensusMark, 'heightM' | 'figureRiseM'>> {
  const represented = inventory.groups.reduce((total, group) => total + group.count, 0);
  return represented === inventory.count
    ? succeeded({ inventory, represented })
    : failed({
      kind: 'outside-law', law: 'animals represented by the census mark',
      says: `The census for ${inventory.address} gives ${inventory.count} animals and the groups represent ${represented}.`,
    });
}
