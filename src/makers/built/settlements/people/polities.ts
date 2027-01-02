import { childOf } from '../../../../core/random/chain';
import type { Moment } from '../../../../universe/time/clock';
import type { Common } from '../../../../universe/common';
import { origins, type Law, type Origin } from '../../../../universe/web/origins';
import { developmentAt, LANDING_HEADS, LONGEST_LIFE, settleYears } from '../development';
import { PEOPLE_AGE_GYR } from '../../../../universe/systems/air/oxygen';
import { buildOrbitalNets } from '../orbit-nets';
import { deriveWorldPeople, isWorldHabitableForPeople, type CivilisationSnapshot, type WorldCauses, type WorldPeopleRecord } from './index';
import { evaluateCivilisationAt } from './evaluate';
import { colonyPassage } from './colony';
import { elapsedYearsBetween, LIGHT_YEARS_PER_PC, lightTravelTicksForPc, momentAtElapsedYears, spaceDistance3Pc, YEAR_S, type Parsec, type PopulationCount, type SpacePoint3Pc, type Watts, type Years } from '../units';

export interface StarWorlds { readonly address: string; readonly atPc: SpacePoint3Pc; readonly worlds: readonly WorldCauses[] }
export interface StarsNear { near(at: SpacePoint3Pc, withinPc: Parsec, most: number): readonly StarWorlds[] }
export interface PolityScene { readonly galaxySeed: number; readonly stars: StarsNear; readonly how: Common }

// source: OURS, one people that sets out for the stars in ten cells of 500 pc and 100,000 years
const BEGINNINGS: Law = { name: 'peoples.origins', cellPc: 500, windowS: 1e5 * YEAR_S, many: 0.1 };
export const MOST_REACH_PC: Parsec = 1000;
const HOME_WITHIN_PC = 5, HOMES_ASKED = 32;
// source: OURS, a town ship goes ten light years and settles before the next one leaves
const HOP_PC: Parsec = 10 / LIGHT_YEARS_PER_PC;

export interface Polity { readonly seed: number; readonly home: StarWorlds; readonly record: WorldPeopleRecord; readonly expeditionSince?: Moment }
export interface Hold { readonly polity: Polity; readonly arrivedYears: Years; readonly since: Moment; readonly until: Moment; readonly colony?: WorldPeopleRecord; readonly independentSince?: Moment }
export interface StarAnswer {
  readonly star: StarWorlds;
  readonly moment: Moment;
  readonly holder: Hold | null;
  readonly status: 'home' | 'colony' | 'their own' | 'ruins' | 'nobody';
  readonly record: WorldPeopleRecord | null;
  readonly snapshot: CivilisationSnapshot | null;
  readonly waiting: readonly Hold[];
  readonly ruins: readonly Hold[];
  readonly cost: { readonly beginnings: number; readonly starsAsked: number; readonly homesNotInYet?: number };
  readonly why: readonly string[];
}

const pointOf = ({ at: [x, y, z] }: Origin): SpacePoint3Pc => [x, y, z];
const fitHome = (star: StarWorlds) => star.worlds.find(w => { const fit = isWorldHabitableForPeople(w, false); return fit.fit && fit.origin === 'native'; });

export function expeditionSites(galaxySeed: number, how: Common, at: SpacePoint3Pc, now: Moment) {
  return origins(galaxySeed, BEGINNINGS, at, MOST_REACH_PC + HOME_WITHIN_PC, now, 2 * LONGEST_LIFE * YEAR_S, { ...how, imagined: how.peoples });
}

export const homesNearExpedition = <T>(stars: { near(at: SpacePoint3Pc, withinPc: Parsec, most: number): readonly T[] }, at: SpacePoint3Pc) =>
  stars.near(at, HOME_WITHIN_PC, HOMES_ASKED);
// source: OURS, a star and its worlds are told to the same age but for the rounding of the two ways to it
const AGE_SLACK_GYR = 0.01;
export const mayHaveSent = ({ ageGyr }: { readonly ageGyr: number }) => ageGyr + AGE_SLACK_GYR >= PEOPLE_AGE_GYR;
export const nearExpeditions = (sites: readonly Origin[]) => ({ points: sites.map(({ at }) => at), withinPc: HOME_WITHIN_PC, most: HOMES_ASKED });

export function politiesNear({ galaxySeed, stars, how }: PolityScene, at: SpacePoint3Pc, now: Moment) {
  const born = expeditionSites(galaxySeed, how, at, now);
  let starsAsked = 0;
  const polities = born.flatMap((origin): Polity[] => {
    const near = homesNearExpedition(stars, pointOf(origin)), home = near.find(fitHome);
    starsAsked += near.length;
    const world = home && fitHome(home);
    if (!home || !world) return [];
    const record = deriveWorldPeople(world, { peoplesRarity: 1 }, { peopleSeed: origin.seed, originMoment: origin.born });
    return record ? [{ seed: origin.seed, home, record }] : [];
  });
  return { polities, cost: { beginnings: born.length, starsAsked } };
}

function departureYears({ record: { plan, originMoment }, expeditionSince }: Polity): Years | null {
  const reached = plan.steps.stars.firstReachedYears;
  return reached === null || expeditionSince === undefined ? reached : Math.max(reached, elapsedYearsBetween(expeditionSince, originMoment));
}

export function arrivalYears(polity: Polity, at: SpacePoint3Pc): Years | null {
  const { home, record: { plan, baseRecord } } = polity;
  const farPc = spaceDistance3Pc(home.atPc, at), departure = departureYears(polity);
  if (farPc === 0) return 0;
  if (departure === null || farPc > MOST_REACH_PC) return null;
  return departure + farPc * LIGHT_YEARS_PER_PC / plan.fleetSpeedC
    + Math.floor(farPc / HOP_PC) * settleYears(baseRecord.demography.generationYears);
}

function holdsOf(polities: readonly Polity[], star: StarWorlds, now: Moment) {
  const came = polities.flatMap(polity => {
    const arrivedYears = arrivalYears(polity, star.atPc), { originMoment, fall } = polity.record;
    if (arrivedYears === null || arrivedYears >= fall.years) return [];
    const since = momentAtElapsedYears(originMoment, arrivedYears), until = momentAtElapsedYears(originMoment, fall.years);
    return since <= now ? [{ polity, arrivedYears, since, until }] : [];
  }).sort((a, b) => a.since < b.since ? -1 : a.since > b.since ? 1 : a.polity.seed - b.polity.seed);
  const ruins: Hold[] = [], waiting: Hold[] = [], told = momentAtElapsedYears(now, -LONGEST_LIFE);
  let holder: Hold | null = null, free: Moment | null = null;
  for (const claim of came) {
    const since = free !== null && free > claim.since ? free : claim.since;
    if (claim.until <= now) {
      if (since < claim.until && claim.since >= told) ruins.push(holdOf({ ...claim, since }, star));
    } else if (holder) waiting.push(claim);
    else holder = holdOf({ ...claim, since }, star);
    if (free === null || claim.until > free) free = claim.until;
  }
  return { holder, waiting, ruins };
}

const best = (worlds: readonly WorldCauses[], like: number) => worlds.reduce<WorldCauses | undefined>(
  (a, b) => !a || Math.abs(b.temperatureK - like) < Math.abs(a.temperatureK - like) ? b : a, undefined);

function holdOf(hold: Hold, star: StarWorlds): Hold {
  if (hold.arrivedYears === 0) return hold;
  const colony = colonyOf(hold, star);
  if (!colony) return hold;
  const colonyEnd = momentAtElapsedYears(hold.since, colony.fall.years);
  const selfSustaining = momentAtElapsedYears(hold.since, settleYears(colony.baseRecord.demography.generationYears));
  if (selfSustaining <= hold.until && hold.until < colonyEnd && colony.plan.handFoodCapacityHeads >= LANDING_HEADS) {
    return { ...hold, colony, independentSince: hold.until };
  }
  if (hold.until >= colonyEnd) return { ...hold, colony };
  return { ...hold, colony: { ...colony, fall: {
    years: elapsedYearsBetween(hold.until, hold.since),
    cause: 'shipments from the mother people stopped before the colony could feed itself',
  } } };
}

function colonyOf({ polity, since }: Hold, star: StarWorlds): WorldPeopleRecord | null {
  const { seed, home, record: { baseRecord, plan, fall, originMoment, bodyAddress } } = polity;
  const sites = star.worlds.filter(world => isWorldHabitableForPeople(world, baseRecord.family === 'other').fit);
  const world = best(sites, 0.5 * (baseRecord.causesNeeded.minTempK + baseRecord.causesNeeded.maxTempK));
  const departure = departureYears(polity);
  if (!world || departure === null) return null;
  const brings = developmentAt(plan, departure, fall).active;
  const departed = momentAtElapsedYears(originMoment, departure);
  const passage = colonyPassage(home.address, bodyAddress, seed, baseRecord, departed, since, plan.fleetSpeedC, brings);
  return deriveWorldPeople(world, { peoplesRarity: 1 }, {
    forcePresent: true, origin: 'arrived', peopleSeed: childOf(seed, 'community', spaceSlot(star, home)),
    originMoment: since, baseRecord, development: { brings }, passage,
  });
}

const spaceSlot = ({ atPc: a }: StarWorlds, { atPc: b }: StarWorlds) => a.reduce((n, x, i) => n * 2053 + Math.round((x - b[i]!) * 16) + 32768 >>> 0, 1);

export function starAt(scene: PolityScene, star: StarWorlds, moment: Moment): StarAnswer {
  const nothing = { star, moment, holder: null, record: null, snapshot: null, waiting: [], ruins: [], status: 'nobody' as const, cost: { beginnings: 0, starsAsked: 0 } };
  if (!(scene.how.peoples > 0)) return { ...nothing, why: ['peoples are off in this universe'] };
  const { polities, cost } = politiesNear(scene, star.atPc, moment);
  const local = star.worlds.flatMap(world => {
    const own = deriveWorldPeople(world, { peoplesRarity: scene.how.peoples });
    return own?.origin === 'native' ? [own] : [];
  });
  return starFromPeoples(star, moment, polities, local, cost);
}

export function starFromPeoples(star: StarWorlds, moment: Moment, polities: readonly Polity[],
  local: readonly WorldPeopleRecord[], cost: StarAnswer['cost']): StarAnswer {
  const { holder, waiting, ruins } = holdsOf(polities, star, moment);
  if (holder?.arrivedYears !== 0) for (const own of local) {
    const snapshot = evaluateCivilisationAt(own, moment);
    if (snapshot.alive && !(holder && holder.since < own.originMoment)) return { star, moment, holder: null, record: own, snapshot, waiting: holder ? [holder, ...waiting] : waiting, ruins, status: 'their own', cost, why: snapshot.reasons };
  }
  for (const prior of ruins) {
    if (!prior.colony || prior.independentSince === undefined || holder && holder.since < prior.independentSince) continue;
    const snapshot = evaluateCivilisationAt(prior.colony, moment);
    if (snapshot.alive) return {
      star, moment, holder: null, record: prior.colony, snapshot, waiting: holder ? [holder, ...waiting] : waiting,
      ruins, status: 'their own', cost, why: ['the colony sustained itself when its home people fell', ...snapshot.reasons],
    };
  }
  if (!holder) {
    const last = ruins.at(-1), own = local.find(people => moment >= people.originMoment && !evaluateCivilisationAt(people, moment).alive);
    const record = last ? last.colony ?? (last.arrivedYears === 0 ? last.polity.record : null) : own ?? null;
    const snapshot = record && evaluateCivilisationAt(record, moment);
    return { star, moment, holder, record, snapshot, waiting, ruins, cost,
      status: ruins.length || record ? 'ruins' : 'nobody',
      why: ruins.length ? [...ruins.map(r => `held for ${Math.round(elapsedYearsBetween(r.until, r.since))} years`), ...snapshot?.reasons ?? []]
        : snapshot?.reasons ?? ['no people has come here yet'],
    };
  }
  const atHome = holder.arrivedYears === 0, record = atHome ? holder.polity.record : holder.colony ?? null;
  const snapshot = record && evaluateCivilisationAt(record, moment);
  const { plan } = holder.polity.record, from = holder.polity.home.address;
  return { star, moment, holder, record, snapshot, waiting, ruins, status: snapshot?.alive === false ? 'ruins' : atHome ? 'home' : 'colony', cost,
    why: [atHome ? 'they began here' : `ships of ${plan.fleetSpeedC.toFixed(3)} c came from ${from}, ${(spaceDistance3Pc(holder.polity.home.atPc, star.atPc) * LIGHT_YEARS_PER_PC).toFixed(1)} light years away, ${Math.round(holder.arrivedYears)} years after the first camps`, ...atHome ? [] : [`they could: ${plan.steps.stars.reason}`],
      ...waiting.map(w => `held already when others came from ${w.polity.home.address}`), ...snapshot?.reasons ?? ['no world to stand on: only its light is theirs']] };
}

export interface SeenStar { readonly answer: StarAnswer; readonly lightYears: number; readonly dimmedShare: number; readonly heatW: Watts; readonly heatK: number; readonly nightLightW: Watts; readonly radioW: Watts }
export function starSeenFrom(scene: PolityScene, star: StarWorlds, fromPc: SpacePoint3Pc, moment: Moment): SeenStar {
  const farPc = spaceDistance3Pc(star.atPc, fromPc);
  return starLight(starAt(scene, star, moment - lightTravelTicksForPc(farPc)), farPc);
}

export function starLight(answer: StarAnswer, farPc: Parsec): SeenStar {
  const { record, snapshot } = answer;
  const nets = record && snapshot ? buildOrbitalNets(record.causes, snapshot) : null;
  return { answer, lightYears: farPc * LIGHT_YEARS_PER_PC, dimmedShare: nets?.swarm.collectedShare ?? 0, heatW: nets?.swarm.collectedPowerW ?? 0, heatK: nets?.swarm.wasteHeatK ?? 0,
    nightLightW: nets?.emissions.nightLightPowerW ?? 0, radioW: nets?.emissions.radioPowerW ?? 0 };
}

export interface HolderSum { readonly home: string; readonly stars: number; readonly heads: PopulationCount; readonly powerW: Watts }
export function sumsByHolder(answers: readonly StarAnswer[]): ReadonlyMap<string, HolderSum> {
  const sums = new Map<string, HolderSum>();
  for (const { star, holder, snapshot } of answers) {
    if (!snapshot) continue;
    const home = holder?.polity.home.address ?? star.address, had = sums.get(home) ?? { home, stars: 0, heads: 0, powerW: 0 };
    sums.set(home, { home, stars: had.stars + 1, heads: had.heads + snapshot.populationCount, powerW: had.powerW + snapshot.totalPowerW });
  }
  return sums;
}
