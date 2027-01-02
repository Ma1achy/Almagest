import { lifeStageAt } from '../habitat/world';
import { climateAt } from './planet/climate';
import { foodAt, type Food } from './food';
import { linkOpen, provinceK, type Atlas } from './planet/places';
import type { LineageWorld } from './planet/setting';
import { traitsAt } from './traits';
import { STEP_GYR, treeOf, type Occupancy } from './tree';

export interface Stepped {
  readonly of: 'star' | 'air' | 'sea' | 'places' | 'food' | 'life' | 'traits' | 'peoples';
  readonly what: string;
  readonly before: string;
  readonly after: string;
  readonly why: string;
}

const show = (x: number, digits = 1) => x.toFixed(digits);
export const stageOf = (world: LineageWorld, occupied: Occupancy) => lifeStageAt({
  worldSeed: world.seed, ageGyr: occupied.climate.ageGyr, oxygenShare: world.oxygenShare, oxygenAgeGyr: world.ageGyr,
  liquidSea: occupied.climate.seaShare > 0, imagined: 0, pressurePa: world.pressurePa, meanWarmthK: occupied.climate.meanK,
}, occupied.climate.ageGyr).stage;

export function knockOn(before: LineageWorld, after: LineageWorld, atlas: Atlas, ageGyr: number): Stepped[] {
  const seen = (world: LineageWorld) => {
    const occupied = treeOf(world, atlas).at(ageGyr);
    return { world, occupied, food: foodAt(world, atlas, occupied, stageOf(world, occupied)) };
  };
  const a = seen(before), b = seen(after), ca = climateAt(before, a.occupied.climate.ageGyr), cb = climateAt(after, b.occupied.climate.ageGyr), out: Stepped[] = [];
  const add = (of: Stepped['of'], what: string, x: string, y: string, why: string) => { if (x !== y) out.push({ of, what, before: x, after: y, why }); };
  add('star', 'starlight on the world, Earth units', show(ca.fluxEarth, 3), show(cb.fluxEarth, 3), 'the change of the star or of the orbit');
  add('air', 'mean warmth, C', show(ca.meanK - 273.15), show(cb.meanK - 273.15), 'the warmth follows the light and the air, and weathering takes some of it back');
  add('air', 'share under ice', show(ca.iceShare, 3), show(cb.iceShare, 3), 'ice reaches down as far as the zone is colder than -10 C');
  add('sea', 'sea level, m', show(ca.seaLevelM, 0), show(cb.seaLevelM, 0), 'water goes into the ice or comes out of it, or there is more or less of it');
  for (const link of atlas.links) {
    const was = linkOpen(before.seed, atlas, link, ca), is = linkOpen(after.seed, atlas, link, cb);
    add('places', `${atlas.provinces[link.a]!.name} to ${atlas.provinces[link.b]!.name}`, was ? 'joined' : 'parted', is ? 'joined' : 'parted', 'the sea level moved across the sill between them');
  }
  for (const p of atlas.provinces) {
    const was = p.sea || p.heightM > ca.seaLevelM, is = p.sea || p.heightM > cb.seaLevelM;
    add('places', p.name, was ? 'land or sea' : 'under the sea', is ? 'land or sea' : 'under the sea', `the sea level moved past its ${show(p.heightM, 0)} m`);
    const x = provinceK(before.seed, p, ca) - 273.15, y = provinceK(after.seed, p, cb) - 273.15;
    if (Math.abs(x - y) > 3) add('places', `warmth at ${p.name}, C`, show(x), show(y), 'its zone and height in the new air');
  }
  const total = (food: Food) => [food.landPgCYr, food.seaPgCYr, food.peopleMillions] as const;
  add('food', 'plants grow on land, Pg of carbon a year', show(total(a.food)[0]), show(total(b.food)[0]), 'warmth and rain on the places that still stand and hold plants');
  add('food', 'plants grow in the sea, Pg of carbon a year', show(total(a.food)[1]), show(total(b.food)[1]), 'light and warmth of the seas');
  const ids = (occupied: Occupancy) => new Set([...occupied.held].flatMap(([, places]) => [...places.values()]));
  const had = ids(a.occupied), has = ids(b.occupied), ends = new Map(b.occupied.endings.map(e => [e.id, e]));
  for (const id of [...had].sort()) if (!has.has(id)) {
    const end = ends.get(id);
    out.push({ of: 'life', what: id, before: 'living', after: 'gone', why: end ? `${end.why}, at ${show(end.step * STEP_GYR, 3)} Gyr` : 'its line never came to be in this history' });
  }
  for (const id of [...has].sort()) if (!had.has(id)) {
    const born = b.occupied.branches.get(id)!;
    out.push({ of: 'life', what: id, before: 'not there', after: 'living', why: `${born.cause === 'filled' ? 'it took an empty place' : born.cause === 'parted' ? 'its place was parted from the rest' : 'it came to a new land'}, at ${show(born.bornStep * STEP_GYR, 3)} Gyr` });
  }
  for (const id of [...had].sort()) if (has.has(id)) {
    const x = traitsAt(before, atlas, a.occupied.branches, id, a.occupied.climate.ageGyr), y = traitsAt(after, atlas, b.occupied.branches, id, b.occupied.climate.ageGyr);
    if (Math.abs(x.warmthC - y.warmthC) > 2) add('traits', `${id} warmth it suits, C`, show(x.warmthC), show(y.warmthC), 'its home is warmer or colder');
    if (Math.abs(x.sizeClass - y.sizeClass) > 0.03) add('traits', `${id} size class`, show(x.sizeClass, 2), show(y.sizeClass, 2), 'cold makes larger bodies');
  }
  add('peoples', 'people the hunting and gathering would feed, millions', show(total(a.food)[2]), show(total(b.food)[2]), 'food on the lands where there is game');
  return out;
}
