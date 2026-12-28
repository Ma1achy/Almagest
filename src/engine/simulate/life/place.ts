import { draw, inCell as cellChainSeed } from '../../../core/random/chain';
import { direction } from '../../../core/math/geometry/cube';
import { succeeded, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';
import { cubeCellAreaM2, evaluateNeeds, homeRealm, isAnimal, isTall, movedTo, type ConditionsFault, type Dir3, type Place as LifePlace, type PlaceSpecies, type PlaceWeb, type Role, type SpeciesRecord, type WorldLife } from '../../../makers/life/biospheres';
import type { Fields } from '../../run/fields/index';
import type { Cell } from '../../run/things/kind';
import type { Item, Place } from '../../../makers/shared/records/things';
import { standing } from '../../../core/physics/frames/stand';

export const LIFE_PLACE_LAYERS = [
  { name: 'canopy', cellM: 130, reachM: 1600 },
  { name: 'mid', cellM: 48, reachM: 400 },
  { name: 'ground', cellM: 16, reachM: 90 },
] as const;

interface StandingLifeData { readonly species: SpeciesRecord; readonly variant: PlaceSpecies['variant']; readonly heightM: number; readonly lengthM: number; readonly canopyRadiusM: number; readonly massKg: number; readonly groupSize: number; readonly activity: number }
export type StandingLifeItem = Item<StandingLifeData>;
export interface CellLifeResult { readonly cell: Cell; readonly areaM2: number; readonly web: PlaceWeb; readonly items: readonly StandingLifeItem[]; readonly expectedByRole: Readonly<Record<Role, number>> }

export const layerOfSpecies = (species: SpeciesRecord): 0 | 1 | 2 => isTall(species) ? 0 : species.body.heightM.value >= 0.45 || species.body.massKg.value >= 1 ? 1 : 2;

function dirInCell({ level, at }: Cell, u: number, v: number): Dir3 {
  const n = 2 ** level;
  return direction(at[0], 2 * (at[1] + u) / n - 1, 2 * (at[2] + v) / n - 1);
}

function placeAt({ dry, wet, fresh, ...rest }: LifePlace, dir: Dir3, heightM: number, lapseKM: number): LifePlace {
  const land = heightM >= 0;
  return { ...rest, dir, landShare: land ? 1 : 0, freshShare: land ? rest.freshShare : 0, ...land && dry ? { dry: movedTo(dry, dir, heightM, lapseKM) } : {}, ...land && fresh ? { fresh } : {}, ...!land && wet ? { wet: movedTo(wet, dir, heightM, lapseKM) } : {}, landWithinM: 0, waterWithinM: 0 };
}

const TRIES = 4;
interface StandAsk { readonly cell: Cell; readonly date: Moment; readonly fields?: Fields; readonly lapseKM: number; readonly most?: number }

export function standsInCell(life: WorldLife, { cell, date, fields, lapseKM, most = 128 }: StandAsk): Result<CellLifeResult, ConditionsFault> {
  const { radiusM } = life.world, layer = cell.layer ?? 0, middle = dirInCell(cell, 0.5, 0.5), found = life.webAt(middle, date);
  if (!found.ok) return found;
  const web = found.value, areaM2 = cubeCellAreaM2({ face: cell.at[0], level: cell.level, i: cell.at[1], j: cell.at[2] }, radiusM), expectedByRole: Record<Role, number> = { producer: 0, eater: 0, hunter: 0, decomposer: 0 };
  for (const s of web.species) expectedByRole[s.record.role] += s.densityPerM2 * areaM2;
  const heightM = (dir: Dir3) => fields ? fields.at('land.height', { body: cell.frame, dir: [...dir], radiusM }) : life.conditions.heightM(dir, date);
  const items: StandingLifeItem[] = [];
  for (const kind of web.species.filter(s => layerOfSpecies(s.record) === layer)) {
    const { record, variant, activity } = kind, groupSize = isAnimal(record) ? kind.groupSize : 1, expected = kind.densityPerM2 * areaM2 / groupSize, whole = Math.floor(expected), [face, i, j] = cell.at;
    const count = whole + Number(draw(cellChainSeed(record.seed, 'stand', face, cell.level, i, j, layer), 'place.frac') < expected - whole);
    for (let k = 0; k < Math.min(count, TRIES * most) && items.length < most; k++) {
      const seed = cellChainSeed(record.seed, 'individual', face, cell.level, i, j, k), dir = dirInCell(cell, draw(seed, 'place.u'), draw(seed, 'place.v')), high = heightM(dir), wet = homeRealm(record) === 'wet';
      if (wet !== high < 0 || evaluateNeeds(record, placeAt(web.place, dir, high, lapseKM), isTall(record) || isAnimal(record) ? undefined : web.cover.understoryLight).fit <= 0) continue;
      const aboveM = wet ? high * draw(seed, 'place.sub') : draw(seed, 'place.medium') < record.media.feeds.air * activity ? 8 + 25 * draw(seed, 'place.alt') : high < 0 ? 0 : high, size = 0.85 + 0.3 * draw(seed, 'place.size');
      const rM = radiusM + (wet ? aboveM : Math.max(high, 0) + (aboveM === high ? 0 : aboveM)), place: Place = { frame: cell.frame, offset: [dir[0] * rM, dir[1] * rM, dir[2] * rM], turn: standing([...dir], 2 * Math.PI * draw(seed, 'place.yaw')) }, { body } = record, high1 = variant.heightScale * size;
      items.push({ n: items.length, place, size, data: { species: record, variant, heightM: body.heightM.value * high1, lengthM: body.lengthM.value * high1, canopyRadiusM: body.canopyRadiusM.value * high1, massKg: body.massKg.value * variant.massScale * size ** 3, groupSize, activity } });
    }
  }
  return succeeded({ cell, areaM2, web, items, expectedByRole });
}
