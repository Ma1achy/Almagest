import { byName, draw } from '../../../../core/random/chain';
import { phase, rate, YEAR_S } from '../../../../universe/time/clock';
import type { PlaceSpecies, PlaceWeb } from '../web';
import { growthByMonth } from '../web';
import { homeRealm } from './niche';
import { seasonAt, type LifeWorld } from './world';

export interface Swing { readonly preyId: string; readonly hunterId: string; readonly periodYr: number; readonly reach: number; readonly turn: number }

// source: PRIOR, how far numbers go up and down where a hunter lives on one prey and takes most of it (Elton & Nicholson 1942: lynx and hare some tenfold)
const WIDEST = 1.2, LEAST_TIE = 0.1;
// source: Peterson, Page & Dodge 1984, years between peaks over the mass of the prey, kg
const periodYr = (kg: number) => 8.15 * kg ** 0.26;

export function swingsOf(web: PlaceWeb, worldSeed: number): Swing[] {
  const kg = new Map(web.species.map(s => [s.record.id, s])), taken = new Set<string>(), region = (web.region ?? web.seaRegion)?.address ?? 'nowhere';
  const role = (id: string) => kg.get(id)!.record.role;
  return web.meals.filter(m => role(m.eaterId) === 'hunter' && role(m.foodId) !== 'producer' && role(m.foodId) !== 'decomposer')
    .map(m => ({ ...m, tie: Math.sqrt(m.shareOfDiet * m.shareOfFood) }))
    .sort((a, b) => b.tie - a.tie || (a.eaterId + a.foodId < b.eaterId + b.foodId ? -1 : 1))
    .flatMap(({ eaterId, foodId, tie }) => {
      if (tie < LEAST_TIE || taken.has(eaterId) || taken.has(foodId)) return [];
      taken.add(eaterId).add(foodId);
      return [{ preyId: foodId, hunterId: eaterId, periodYr: periodYr(kg.get(foodId)!.record.body.massKg.value), reach: WIDEST * tie, turn: draw(byName(worldSeed, 'community', `swing:${region}:${foodId}:${eaterId}`), 'swing.turn') }];
    });
}

function meanOfExp(reach: number): number {
  let sum = 1, term = 1;
  for (let k = 1; k < 12; k++) { term *= (reach / 2 / k) ** 2; sum += term; }
  return sum;
}
const swung = (reach: number, angle: number): number => Math.exp(reach * Math.cos(angle)) / meanOfExp(reach);

export interface NumbersNow { readonly speciesId: string; readonly densityPerKm2: number; readonly overMean: number; readonly byYears: number; readonly bySeason: number }

export function numbersNow(world: LifeWorld, web: PlaceWeb): NumbersNow[] {
  const swings = swingsOf(web, world.worldSeed), { month } = seasonAt(web.moment, world.yearS);
  const years = (s: PlaceSpecies): number => {
    const swing = swings.find(x => x.preyId === s.record.id || x.hunterId === s.record.id);
    if (!swing) return 1;
    const angle = 2 * Math.PI * (phase(web.moment, rate(swing.periodYr * YEAR_S)) + swing.turn);
    return swing.preyId === s.record.id ? swung(swing.reach, angle) : swung(0.7 * swing.reach, angle - Math.PI / 2);
  };
  return web.species.map(s => {
    const face = homeRealm(s.record) === 'wet' ? web.place.wet ?? web.place.fresh : web.place.dry, bySeason = face && s.record.ways.seasonal === 'migratory' ? growthByMonth(face)[month]! : 1, byYears = years(s);
    return { speciesId: s.record.id, densityPerKm2: s.densityPerKm2 * byYears * bySeason, overMean: byYears * bySeason, byYears, bySeason };
  });
}
