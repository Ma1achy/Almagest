import { MILKY_WAY_WISH } from '../../universe/census/analogue';
import type { Order } from '../ask';
import type { Wish } from '../../universe/interface';
import type { GalaxyOrder, Range } from '../../universe/catalogue/search';

export const GALAXY_ORDERS: Partial<Record<Order, GalaxyOrder>> = {
  bright: 'brightest', faint: 'faintest', heavy: 'heaviest', light: 'lightest', big: 'largest', small: 'smallest',
};

export const GALAXY_WISHES: Readonly<Record<string, Wish>> = { 'like the milky way': MILKY_WAY_WISH };
type Take = (pattern: RegExp, read?: (match: RegExpExecArray) => void) => boolean;

export function galaxyTraits(take: Take, value: string, count: string, numberOf: (word: string) => number): Wish {
  const bounds = (unit: string, convert: (word: string) => number = Number): Range | undefined => {
    let range: Range | undefined;
    take(new RegExp(` between ${value} and ${value} ?(?:${unit}) `), m => { range = [convert(m[1]!), convert(m[2]!)]; });
    take(new RegExp(` (?:over|above|at least|more than) ${value} ?(?:${unit}) `), m => { range = [convert(m[1]!), range?.[1] ?? Infinity]; });
    take(new RegExp(` (?:under|below|at most|less than) ${value} ?(?:${unit}) `), m => { range = [range?.[0] ?? -Infinity, convert(m[1]!)]; });
    return range;
  };
  const sfrSolarPerYear = bounds('(?:suns?|solar masses) ?(?:/ ?(?:yr|year)|per year|a year)');
  const stars = bounds('suns?|solar masses', word => Math.log10(Number(word)));
  const ageGyr = bounds('gyr|billion years?');
  const inclinationDeg = bounds('(?:degrees?|deg)(?: inclination)?');
  if (stars) take(/ (?:stellar mass|mass in stars) /);
  if (sfrSolarPerYear) take(/ star formation(?: rate)? /);
  if (ageGyr) take(/ (?:mean stellar age|stellar age|age) /);
  if (inclinationDeg) take(/ inclination /);
  let arms: number[] | undefined, bar: boolean | undefined;
  take(new RegExp(` (?:with |has )?${count} (?:spiral )?arms? `), m => { arms = [numberOf(m[1]!)]; });
  if (take(/ (?:unbarred|without (?:a )?bar|no bar) /)) bar = false;
  else if (take(/ (?:with (?:a )?bar|barred)(?! spiral| galax)(?= )/)) bar = true;
  return {
    ...stars && { logStars: [stars[0], stars[1]] }, ...sfrSolarPerYear && { sfrSolarPerYear },
    ...ageGyr && { ageGyr }, ...inclinationDeg && { inclinationDeg }, ...arms && { arms },
    ...bar !== undefined && { bar },
  };
}
