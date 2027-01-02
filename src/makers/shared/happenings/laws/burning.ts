import { draw } from '../../../../core/random/chain';
import { seconds, steps, YEAR_S } from '../../../../universe/time/clock';
import { MOST_FLASHES_PER_KM2_H } from '../../../../core/physics/matter/weather/storm-flashes';
import { seenOn } from '../../../land/local-ground/effects/lying';
import { FUEL_PROFILES, type FuelProfile } from '../../fire/fuels';
import { fuelMoisturePct, HOUR_S, regrowthShare, spreadFire, type Burn, type FireHour } from '../fire';
import { overlaps, type Happening, type HappeningLaw, type Span, type Told } from '../record';
import { HOUR, hourNumber, hourStart, type PlaceHours } from './place-hours';
import { MOST_HOURS } from './hourly';

export interface Fuel {
  readonly profile: FuelProfile;
  readonly kgM2: number;
}

const ACROSS = 61, CELL_M = 30, WATCHED_KM2 = 25, BURNS_FOR_H = 72, DRY_PCT = 20;
// source: Latham and Williams 2001 (Forest Fires, Academic Press): a few strokes in a hundred that reach dry fuel start a fire.
const STROKES_THAT_LIGHT = 0.03;
// source: PRIOR, grass 0.2 to 0.6 kg/m2 of fine dead fuel by how much of the ground it covers, a wood some 2 kg/m2 of litter and small wood.
export const fuelFrom = (coverShare: number, heightM: number): Fuel =>
  heightM > 3 && coverShare > 0.4
    ? { profile: FUEL_PROFILES.wood, kgM2: 2 * coverShare }
    : { profile: FUEL_PROFILES.grass, kgM2: 0.2 + 0.4 * coverShare };

export function fireHourOf(place: PlaceHours, hour: number): FireHour {
  const sample = place.at(hour)!.sample, lain = seenOn(place.groundAt(hour).lying);
  return {
    eastMS: sample.wind.eastMS,
    northMS: sample.wind.northMS,
    airK: sample.surfaceTemperatureK,
    relativeHumidity: sample.relativeHumidity,
    rainMmH: sample.sky.precipitation.groundRateMmH,
    poreShare: lain.poreShare,
    snowCover: lain.snowCover,
  };
}

const chanceOfFire = (flashesPerKm2H: number): number => 1 - Math.exp(-flashesPerKm2H * WATCHED_KM2 * STROKES_THAT_LIGHT);
const MOST_CHANCE = chanceOfFire(MOST_FLASHES_PER_KM2_H);

export function lights(seed: number, place: PlaceHours, hour: number): boolean {
  const lot = draw(seed, 'happenings.date', hour);
  // source: OURS, the weather of an hour is dear and its lot is not, so the hours no storm could light are never read
  if (lot >= MOST_CHANCE) return false;
  const flashes = place.at(hour)?.sample.sky.storm.flashRatePerKm2H ?? 0;
  if (lot >= chanceOfFire(flashes)) return false;
  const now = fireHourOf(place, hour);
  return fuelMoisturePct({ ...now, rainMmH: 0 }) < DRY_PCT && now.snowCover < 0.5;
}

export function burnFrom(seed: number, fuel: Fuel, place: PlaceHours, hour: number): Burn {
  const ground = { across: ACROSS, cellM: CELL_M, seed: (seed + hour) | 0, fuel: fuel.profile, fuelKgM2: fuel.kgM2 };
  return spreadFire(ground, k => fireHourOf(place, hour + k), (ACROSS * ACROSS - 1) / 2, BURNS_FOR_H);
}

const RECOVERED = 0.95;
const recoveryS = (profile: FuelProfile): number => {
  let low = 0, high = 1000 * YEAR_S;
  for (let n = 0; n < 60; n++) { const middle = (low + high) / 2; if (regrowthShare(profile, middle) < RECOVERED) low = middle; else high = middle; }
  return high;
};

type Direction = NonNullable<Span['area']>['middle'];

export function fireLaws(address: string, seed: number, fuelAt: (direction: Direction) => Fuel | undefined, placeFor: (direction: Direction) => PlaceHours): HappeningLaw[] {
  const burns = new Map<string, Burn>();
  const burnAt = (key: string, fuel: Fuel, place: PlaceHours, hour: number) => {
    let burn = burns.get(key);
    if (!burn) burns.set(key, burn = burnFrom(seed, fuel, place, hour));
    return burn;
  };
  const law = (kind: 'fire' | 'burn-scar'): HappeningLaw => ({
    kind,
    everyS: HOUR_S,
    between(span: Span): Told {
      if (!span.area) return { happenings: [], tooMany: [] };
      const hours = seconds(span.to - span.from) / HOUR_S;
      if (hours > MOST_HOURS) return { happenings: [], tooMany: [{ kind, about: hours, what: 'hours of weather to look through for fire' }] };
      const place = placeFor(span.area.middle), where = span.area.middle.map(x => x.toFixed(4)).join(',');
      const found: Happening[] = [];
      let out = -Infinity;
      for (let hour = hourNumber(span.from) - BURNS_FOR_H; hour <= hourNumber(span.to - 1n); hour++) {
        if (hour <= out || !lights(seed, place, hour)) continue;
        // source: OURS, what grows at a place is dear to know, and most hours have no lightning that could set it on fire
        const fuel = fuelAt(span.area.middle);
        if (!fuel) break;
        const burn = burnAt(`${where}/${hour}`, fuel, place, hour);
        out = hour + Math.ceil(burn.endS / HOUR_S);
        const start = hourStart(hour), end = start + steps(burn.endS);
        const one: Happening = {
          id: `${address}/${kind}/${where}/${hour}`,
          kind,
          label: kind === 'fire' ? `${fuel.profile.label} set by lightning` : 'Burnt ground coming back',
          start: kind === 'fire' ? start : end,
          peak: kind === 'fire' ? start + HOUR : end,
          end: kind === 'fire' ? end : end + steps(recoveryS(fuel.profile)),
          strength: burn.burntM2,
          unit: 'm²',
          onGround: span.area.middle,
          reachM: ACROSS * CELL_M / 2,
          why: kind === 'fire' ? 'a stroke reached dry plants and the wind of each hour carried the flames on' : 'ash, then new growth, where the fire passed',
          ...kind === 'burn-scar' && { parent: `${address}/fire/${where}/${hour}` },
        };
        if (overlaps(one, span)) found.push(one);
      }
      return { happenings: found, tooMany: [] };
    },
  });
  return [law('fire'), law('burn-scar')];
}
