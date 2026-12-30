import { byName, childOf, draw } from '../../../core/random/chain';
import { cos, sin } from '../../../core/math/det';
import { failed, succeeded } from '../../../core/result';
import type { Economy, TownEconomy } from '../../../makers/built/goods/shape';
import { MAKINGS } from '../../../makers/built/goods/makings';
import type { WorldPeopleRecord } from '../../../makers/built/settlements/people';
import type { CrowdMark, Doing, Dweller, Dwellers, Garment, Role } from '../../../makers/built/settlements/people/dweller-face';
import type { Answer } from '../../../universe/address/faces';
import { SECOND, type Moment } from '../../../universe/time/clock';
import { peopleBody } from './body';
import { censusOf, householdOf, roleOfPosition, type Census } from './census';
import { doingOf, FEAST_EVERY, shiftsOf, type Clock } from './day';

const HOUR_STEPS = SECOND * 3600n;

export function clockAt(moment: Moment, daySeconds: number, townSeed: number): Clock {
  const day = BigInt(Math.round(daySeconds)) * SECOND;
  const since = ((moment % day) + day) % day, whole = (moment - since) / day;
  return { hour: Number(since / HOUR_STEPS) / (daySeconds / 3600) * 24, day: Number(whole), feast: Number(((whole + BigInt(townSeed % FEAST_EVERY)) % BigInt(FEAST_EVERY) + BigInt(FEAST_EVERY)) % BigInt(FEAST_EVERY)) === 0 };
}

export function townCensus(people: WorldPeopleRecord, economy: Economy, town: TownEconomy): Census {
  const roads = economy.shipments.filter(s => s.from === town.town.address);
  const tonneKm = roads.reduce((sum, s) => sum + s.kg * s.costHoursPerKg * 1000 / 6.7, 0) / 1000;
  return censusOf(town, byName(people.peopleSeed, 'community', town.town.address),
    { growthPerYear: people.baseRecord.demography.annualGrowthRate, generationYears: people.baseRecord.demography.generationYears, householdSize: people.baseRecord.demography.householdSize },
    tonneKm, roads.reduce((sum, s) => sum + s.kg, 0));
}

// source: OURS, a place of work lies out of the middle of the town by its kind, the field farthest
const REACH: Readonly<Record<Doing, number>> = { rest: 0, home: 0, play: 0.1, learn: 0.2, market: 0, feast: 0.05, watch: 0.9, workshop: 0.3, mill: 0.6, works: 0.8, field: 1.6, water: 1.2, road: 0.5, orbit: 0 };

function spot(seed: number, use: string, index: number, fromM: number, toM: number): [number, number] {
  const angle = draw(seed, use, index) * 2 * Math.PI, far = fromM + draw(seed, `${use}.far`, index) * (toM - fromM);
  return [far * cos(angle), far * sin(angle)];
}

export function placeOf(town: TownEconomy, census: Census, home: number, doing: Doing, makingAt: string | null, hour: number): [number, number] {
  // source: OURS, 3000 heads to a square kilometre within a town's walls
  const radius = Math.sqrt(census.heads / 3000 / Math.PI) * 1000, [x, y] = town.town.atM;
  const [hx, hy] = spot(census.seed, 'town.home', home, 0, radius);
  if (doing === 'rest' || doing === 'home') return [x + hx, y + hy];
  const at = spot(census.seed, `town.work.${makingAt ?? doing}`, 0, radius * REACH[doing] * 0.8, radius * REACH[doing]);
  if (doing !== 'road') return [x + at[0], y + at[1]];
  const along = hour < 12 ? hour % 1 : 1 - hour % 1;
  return [x + hx + (at[0] - hx) * along, y + hy + (at[1] - hy) * along];
}

export function dressOf(people: WorldPeopleRecord, economy: Economy, age: number): Garment {
  const cold = 293 - people.causes.temperatureK, inWater = people.baseRecord.environment.medium === 'water';
  const stuff = economy.towns.some(t => t.madeKgDay['cloth'] || t.madeKgDay['sea cloth']) ? 'canvas' : economy.towns.some(t => t.madeKgDay['leather']) ? 'dark hide' : 'hemp fibre';
  // source: OURS, a layer to some 8 K under a skin's comfort in still air, none under water unless cold
  const layers = Math.max(inWater ? 0 : 1, Math.min(4, Math.round(Math.max(0, cold) / 8) + (age < 3 ? 1 : 0)));
  return { stuff: layers ? stuff : 'none', layers };
}

export function doingAt(role: Role, rank: number, trade: string | null, people: WorldPeopleRecord, clock: Clock): Doing {
  const shifts = shiftsOf(role, trade, people.baseRecord.environment.medium === 'water');
  return doingOf(role, rank % shifts.count, shifts, clock);
}

export function dwellersOf(people: WorldPeopleRecord, economy: Economy, moment: Moment, daySeconds: number): Dwellers {
  const found = (address: string, number: number): Answer<{ town: TownEconomy; census: Census }> => {
    const town = economy.towns.find(t => t.town.address === address);
    if (!town) return failed({ kind: 'nothing-there', address, what: 'a town' });
    const census = townCensus(people, economy, town);
    if (!Number.isSafeInteger(number) || number < 0 || number >= census.heads) return failed({ kind: 'nothing-there', address, what: `dweller ${number} of ${census.heads}` });
    return succeeded({ town, census });
  };
  const one = (address: string, number: number): Answer<Dweller> => {
    const at = found(address, number);
    if (!at.ok) return at;
    const { town, census } = at.value, age = census.ageAt(number), { role, trade, rank } = roleOfPosition(census, number);
    const { home, kin } = householdOf(census, number), clock = clockAt(moment, daySeconds, census.seed), doing = doingAt(role, rank, trade, people, clock);
    const making = MAKINGS.find(m => m.id === trade);
    return succeeded({ address: `${address}/dweller/${number}`, town: address, number, ageYears: age, sex: draw(childOf(census.seed, 'individual', number), 'dweller.sex') < 0.5 ? 'female' as const : 'male' as const,
      home, kin, role, trade, dress: dressOf(people, economy, age), tools: making?.tools.map(t => t.good) ?? [], doing, atM: placeOf(town, census, home, doing, trade, clock.hour), carried: doing === 'road' && making ? making.gives[0]!.good : null });
  };
  return {
    one,
    body(address, number) {
      const who = one(address, number);
      if (!who.ok) return who;
      const lifespan = 75 * people.baseRecord.demography.generationYears / 25;
      const built = peopleBody(people, address, number, Math.min(1, who.value.ageYears / lifespan), who.value.sex, moment);
      return built.ok ? built : failed({ kind: 'outside-law', law: built.error.kind, says: 'reason' in built.error ? String(built.error.reason) : `No body can be grown for ${address}` });
    },
    crowd(address) {
      const at = found(address, 0);
      if (!at.ok) return at;
      return succeeded(crowdOf(people, at.value.census, clockAt(moment, daySeconds, at.value.census.seed)));
    },
  };
}

export function crowdOf(people: WorldPeopleRecord, census: Census, clock: Clock): CrowdMark[] {
  const marks = new Map<string, CrowdMark>(), [from, to] = census.working, inWater = people.baseRecord.environment.medium === 'water';
  const add = (role: Role, doing: Doing, heads: number) => {
    if (!heads) return;
    const key = `${role}|${doing}`;
    marks.set(key, { role, doing, heads: (marks.get(key)?.heads ?? 0) + heads });
  };
  add('elder', doingOf('elder', 0, { count: 1, night: 0 }, clock), from);
  add('child', doingOf('child', 0, { count: 1, night: 0 }, clock), census.heads - to);
  let start = 0;
  for (const [role, count, trade] of census.roles) {
    const shifts = shiftsOf(role, trade, inWater);
    for (let shift = 0; shift < shifts.count; shift++) add(role, doingOf(role, shift, shifts, clock), Math.floor((count + shifts.count - 1 - shift) / shifts.count));
    start += count;
  }
  add('home', doingOf('home', 0, { count: 1, night: 0 }, clock), to - from - start);
  return [...marks.values()].sort((a, b) => a.role.localeCompare(b.role) || a.doing.localeCompare(b.doing));
}
