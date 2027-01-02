import { faceOf, texelM } from '../../../core/math/geometry/cube';
import { len } from '../../../core/math/vec';
import { failed } from '../../../core/result';
import { cellLevel, cellMiddle } from '../../run/things/place';
import { cubeCellAreaM2 } from '../../../makers/life/biospheres/fields';
import type { Life } from '../../../makers/life/biospheres/gives';
import { animalInventory, type AnimalInventory } from '../../../makers/life/minds/inventory';
import type { Answer, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import { placeKey, placeParts, type TileAt } from '../../../universe/address/place-key';
import { atPlace } from '../../run/fields/addressed';

// source: the animals-seen census uses square kilometres
const CENSUS_WIDTH_M = 1000;

export const censusLevel = (radiusM: number) => cellLevel(radiusM, CENSUS_WIDTH_M);

export function censusTileAt(direction: Spot['direction'], radiusM: number): TileAt {
  const level = censusLevel(radiusM);
  const across = 2 ** level;
  const { face, u, v } = faceOf(direction);
  const at = (axis: number) => Math.min(across - 1, Math.floor((axis + 1) * across / 2));
  return { face, level, i: at(u), j: at(v) };
}

export function tileSpot(address: string, { face, level, i, j }: TileAt, radiusM: number): Spot {
  return { direction: [...cellMiddle({ frame: address, level, at: [face, i, j] }, radiusM).dir], cellM: texelM(radiusM, level) };
}

export async function inventoryAt(take: Take, asked: PlaceAsked, life: Life, where: Spot | TileAt): Promise<Answer<AnimalInventory>> {
  const parts = placeParts(asked.address);
  if (!parts.ok || !parts.value.body) {
    return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for the animal census' });
  }
  const { galaxy, star, body } = parts.value;
  const ground = await atPlace(take, 'ground', { ...asked, address: placeKey({ galaxy, star, body }) });
  if (!ground.ok) return ground;
  const { radiusM } = ground.value;
  if ('direction' in where && !(Math.abs(len(where.direction) - 1) <= 1e-6)) {
    return failed({ kind: 'outside-law', law: 'animal census direction', says: 'Give a unit direction.' });
  }
  const tile = 'direction' in where ? censusTileAt(where.direction, radiusM) : where;
  const { face, level, i, j } = tile;
  if (level !== censusLevel(radiusM) || ![face, i, j].every(Number.isSafeInteger) ||
      face < 0 || face >= 6 || Math.min(i, j) < 0 || Math.max(i, j) >= 2 ** level) {
    return failed({ kind: 'outside-law', law: 'animal census tile', says: 'Give a direction or a tile at the census scale.' });
  }
  const spot = tileSpot(asked.address, tile, radiusM);
  const numbers = life.numbers(spot, cubeCellAreaM2(tile, radiusM));
  return numbers.ok ? animalInventory({ galaxy, star, body }, tile, spot, numbers.value) : numbers;
}
