import { byName } from '../../../../core/random/chain';
import { streamOf } from '../../../../core/stream/index';
import { cos, sin } from '../../../../core/math/det';
import { SECOND, words, type Moment } from '../../../../universe/time/clock';
import { isFemaleBeing, lifeInSlotAtYear, type BeingId } from './lives';
import { addVec3, mixVec3, TAU_RAD, turnFlatVec3, unraised, type FlatM, type Vec3M } from '../math';
import { meetingDurationSeconds, type MeetingKind, type MeetingParticipant, type ScheduledMeeting } from './meetings';
import type { OpenGround } from '../open-ground';
import type { MindRecord } from '../record';
import type { MindWorld } from '../world';
import { slotsInGroup, type SpeciesPopulation } from '../yield';

export type DeathCause = 'hunted' | 'winter' | 'sickness' | 'age' | 'change';
export interface BirthEntry { readonly id: BeingId; readonly at: Moment; readonly mother: BeingId | null }
export interface DeathEntry {
  readonly id: BeingId;
  readonly at: Moment;
  readonly cause: DeathCause;
  readonly meetingId: string | null;
  readonly hunterId: BeingId | null;
}
export interface SlotYearHolder {
  readonly id: BeingId;
  readonly from: Moment | null;
  readonly until: Moment | null;
  readonly huntedAt: ScheduledMeeting | null;
}
// source: MEASURED 2 January 2027, two heights of three that a tile of herds read were those of homes and goals, and nobody asked for them: a plan is flat, and a height is read where an animal stands
export interface GroupHome { readonly centerM: FlatM; readonly radiusM: number }
export interface YearBook {
  readonly year: bigint;
  readonly births: readonly BirthEntry[];
  readonly deaths: readonly DeathEntry[];
  readonly meetings: readonly ScheduledMeeting[];
  readonly holders: ReadonlyMap<string, SlotYearHolder>;
  readonly drawsUsed: number;
}

export const slotMapKey = (speciesId: string, groupIndex: number, slotIndex: number) => `${speciesId}:${groupIndex}:${slotIndex}`;
const share = (word: number) => (word >>> 0) / 4294967296;

export function groupYawRad(world: MindWorld, speciesId: string, groupIndex: number): number {
  return TAU_RAD * share(streamOf(byName(world.seed, 'species', speciesId), 0x7961776e, groupIndex));
}

export function groupHomeOf({ seed, ground }: MindWorld, record: MindRecord, groupIndex: number, groupCount: number): GroupHome {
  const speciesSeed = byName(seed, 'species', record.id);
  const spreadM = Math.min(0.32 * ground.face.sideM, Math.max(400, record.bonds.homeRadiusM * 1.4));
  const angle = TAU_RAD * (groupIndex / Math.max(1, groupCount) + share(speciesSeed));
  const radial = groupCount === 1 ? 0.25 : 0.65 + 0.3 * share(streamOf(speciesSeed, 0x686f6d65, groupIndex));
  return { centerM: ground.nearestOpen([spreadM * radial * cos(angle), spreadM * radial * sin(angle)]), radiusM: record.bonds.homeRadiusM };
}

function openNear(ground: OpenGround, centreM: FlatM | Vec3M, radiusM: number, seed: number, changes: Parameters<OpenGround['isOpenAt']>[2]): Vec3M {
  for (let attempt = 0; attempt < 40; attempt++) {
    const angle = TAU_RAD * share(streamOf(seed, 0x6f70656e, attempt * 2)), away = radiusM * Math.sqrt(share(streamOf(seed, 0x6f70656e, attempt * 2 + 1)));
    const x = centreM[0] + away * cos(angle), y = centreM[1] + away * sin(angle);
    if (ground.isOpenAt(x, y, changes)) return ground.on(x, y);
  }
  return ground.on(...ground.nearestOpen(centreM, changes));
}

interface Holder { pop: SpeciesPopulation; group: number; slot: number; id: BeingId; diedYear: bigint }
interface Fate { at: Moment; cause: DeathCause; meeting: ScheduledMeeting | null }

// source: OLD-exact-minds plan.rs, share of a window by which a group has arrived, and seconds left at its end to walk away
const ARRIVED_SHARE = 0.345;
const LEAVE_SECONDS = 120n;
const HUNT_DEN_M = 41;
const CAMP_SPACINGS = 3.2;

export function buildYearBook(world: MindWorld, populations: readonly SpeciesPopulation[], year: bigint): YearBook {
  const { seed, address, ground, grid, store } = world, days = grid.daysIn(year), firstDay = grid.firstDay(year);
  const [yearLow, yearHigh] = words(year), yearSeed = streamOf(streamOf(seed, 0x79626f6b, yearLow), 0x79626b68, yearHigh);
  const { daySteps } = grid;
  const at = (day: number, dayShare: number): Moment => (firstDay + BigInt(day)) * daySteps + BigInt(Math.floor(dayShare * 2 ** 20)) * daySteps / 1048576n;
  const named = new Map<string, number>();
  const speciesOf = (id: string) => { const known = named.get(id) ?? byName(seed, 'species', id); named.set(id, known); return known; };
  const wordOf = (id: BeingId, salt: number) => {
    const [low, high] = words(id.bornYear), species = speciesOf(id.speciesId);
    return streamOf(streamOf(streamOf(species ^ salt, 0x62696430, (id.groupIndex << 16) | id.slotIndex), 0x62696431, low), 0x62696432, high) >>> 0;
  };
  const chance = (id: BeingId, salt: number) => wordOf(id, salt) / 4294967296;
  const byWord = (salt: number) => (a: Holder, b: Holder) => wordOf(a.id, salt) - wordOf(b.id, salt) || a.slot - b.slot;

  const holders: Holder[] = [];
  let drawsUsed = 0;
  for (const pop of populations) for (let group = 0; group < pop.groupCount; group++) for (let slot = 0; slot < slotsInGroup(pop, group); slot++) {
    const life = lifeInSlotAtYear(seed, address, pop.record, group, slot, year);
    drawsUsed += life.drawsUsed;
    holders.push({ pop, group, slot, id: life.span.id, diedYear: life.span.diedYear });
  }
  const homes = new Map<string, GroupHome>();
  const homeOf = ({ pop, group }: Holder) => {
    const key = `${pop.record.id}:${group}`, home = homes.get(key) ?? groupHomeOf(world, pop.record, group, pop.groupCount);
    homes.set(key, home);
    return home;
  };
  const adult = (h: Holder) => h.id.bornYear <= year - BigInt(Math.max(1, h.pop.record.bonds.maturityYears));
  const female = (h: Holder) => isFemaleBeing(seed, h.pop.record, h.id);

  const births: BirthEntry[] = [], bornDay = new Map<string, number>();
  for (const pop of populations) for (let group = 0; group < pop.groupCount; group++) {
    const own = holders.filter(h => h.pop === pop && h.group === group), { cycle } = pop.record;
    const mothers = own.filter(h => adult(h) && female(h)).sort(byWord(0x41));
    own.filter(h => h.id.bornYear === year).sort(byWord(0x40)).forEach(({ id }, n) => {
      const day = Math.min(days - 8, Math.floor(cycle.breedingYearShare * days + Math.max(2, 0.06 * days) * 0.5 * (chance(id, 1) + chance(id, 2))));
      births.push({ id, at: at(day, 0.04 + 0.06 * chance(id, 3)), mother: mothers.length ? mothers[n % mothers.length]!.id : null });
      bornDay.set(id.key, day);
    });
  }
  const earliestDay = (h: Holder) => (bornDay.get(h.id.key) ?? -3) + 3;

  const fates = new Map<string, Fate>(), prey: Holder[] = [];
  for (const h of holders) {
    if (h.diedYear !== year) continue;
    const { bonds, cycle, id } = h.pop.record, age = Number(year - h.id.bornYear), old = age >= Math.floor(cycle.maxAgeYears * 0.6);
    const hunted = populations.some(p => p.groupCount > 0 && p.record.needs.diet === 'hunt' && p.record.needs.preyIds.includes(id));
    if (hunted && chance(h.id, 5) < (age < bonds.maturityYears || old ? 0.62 : 0.45)) { prey.push(h); continue; }
    const why = chance(h.id, 6), when = chance(h.id, 7), safe = Math.floor(cycle.safeYearShare * days);
    const cause = old && why < 0.6 ? 'age' : why < 0.75 ? 'winter' : 'sickness';
    const day = Math.floor(cause === 'winter' ? days * (0.75 + 0.23 * when) : safe + 4 + (days - safe - 6) * when);
    fates.set(h.id.key, { at: at(Math.min(days - 1, Math.max(earliestDay(h), day)), 0.05 + 0.2 * chance(h.id, 8)), cause, meeting: null });
  }
  prey.sort(byWord(0x77));

  const meetings: ScheduledMeeting[] = [], taken = new Set<string>(), lastEnd = new Map<string, Moment>();
  const windowKey = (h: Holder, time: Moment) => `${h.pop.record.id}:${h.group}:${grid.windowOf(time, h.pop.record.cycle.windowsPerDay)}`;
  const there = (h: Holder, start: Moment, end: Moment) => {
    const parts = h.pop.record.cycle.windowsPerDay, window = grid.windowOf(start, parts), from = grid.windowStart(window, parts), until = grid.windowStart(window + 1n, parts);
    const fate = fates.get(h.id.key), born = bornDay.get(h.id.key);
    return Number(start - from) >= ARRIVED_SHARE * Number(until - from) && end + LEAVE_SECONDS * SECOND <= until && !taken.has(windowKey(h, start)) &&
      (!fate || fate.at > end + 3n * daySteps) && (born === undefined || start > at(born + 1, 0));
  };
  const side = (h: Holder, role: MeetingParticipant['role']): MeetingParticipant => ({ speciesId: h.pop.record.id, groupIndex: h.group, slotIndex: h.slot,
    groupSlots: slotsInGroup(h.pop, h.group), beingId: h.id, role, yawRad: groupYawRad(world, h.pop.record.id, h.group) });
  const spanOf = (h: Holder, kind: MeetingKind, day: number, partShare: number, within: number) => {
    const parts = h.pop.record.cycle.windowsPerDay, part = Math.max(0, Math.min(parts - 1, Math.floor(partShare * parts)));
    const start = at(day, (part + within) / parts);
    return { start, end: start + BigInt(meetingDurationSeconds(kind)) * SECOND };
  };
  // source: OURS, of the hundreds of meetings of a year a picture wants the few of now, so the ground is read for where one is held when it is asked
  const add = (meeting: Omit<ScheduledMeeting, 'goods' | keyof Held> & { goods?: readonly string[] }, held: () => Held, a: Holder, b: Holder) => {
    let places: Held | undefined;
    const at = () => places ??= held();
    const whole: ScheduledMeeting = { goods: [], ...meeting,
      get placeM() { return at().placeM; }, get gatherAM() { return at().gatherAM; }, get gatherBM() { return at().gatherBM; },
      get afterPlaceAM() { return at().afterPlaceAM; }, get afterPlaceBM() { return at().afterPlaceBM; } };
    meetings.push(whole);
    for (const h of [a, b]) {
      taken.add(windowKey(h, meeting.start));
      const last = lastEnd.get(h.id.key);
      if (last === undefined || last < meeting.end) lastEnd.set(h.id.key, meeting.end);
    }
    return whole;
  };

  const hunters = holders.filter(h => h.pop.record.needs.diet === 'hunt' && h.id.bornYear < year), packs = new Map<string, readonly (readonly [SpeciesPopulation, readonly Holder[]])[]>();
  const packsAfter = (prey: string) => {
    const known = packs.get(prey) ?? populations.flatMap(pop => pop.record.needs.preyIds.includes(prey) ? [[pop, hunters.filter(h => h.pop === pop)] as const] : []);
    packs.set(prey, known);
    return known;
  };
  // source: OURS, lots are drawn among all who could hunt there, and who draws the lowest goes; only a lower lot than the lowest so far is asked whether it can come
  const hunterOf = (victim: Holder, start: Moment, end: Moment, huntSeed: number) => {
    let chosen: Holder | undefined, lowest = Infinity;
    for (const [pop, pack] of packsAfter(victim.pop.record.id)) {
      if (!pack.length) continue;
      const species = byName(huntSeed, 'species', pop.record.id);
      for (const h of pack) {
        const lot = streamOf(species, 0x77686f30, h.group * 256 + h.slot) >>> 0;
        if (lot < lowest && there(h, start, end)) { chosen = h; lowest = lot; }
      }
    }
    return chosen;
  };
  const huntOn = (victim: Holder, day: number, huntSeed: number, caught: boolean) => {
    const partShare = share(streamOf(huntSeed, 0x77707274, 0)) < 0.5 ? 0.25 : 0.67;
    const { start, end } = spanOf(victim, 'hunt', day, partShare, 0.45 + 0.2 * share(streamOf(huntSeed, 0x776f6666, 0)));
    if (!there(victim, start, end) || caught && (lastEnd.get(victim.id.key) ?? start - 1n) >= start) return undefined;
    const hunter = hunterOf(victim, start, end, huntSeed);
    if (!hunter) return undefined;
    const changes = store.activeAt(start);
    return add({ id: `hunt:${year}:${victim.id.key}:${day}`, kind: 'hunt', seed: huntSeed, start, end,
      sideA: side(hunter, 'predator'), sideB: side(victim, 'prey'), outcome: caught ? 'caught' : 'escaped' }, () => {
      const home = homeOf(victim), placeM = openNear(ground, home.centerM, home.radiusM * 0.85, huntSeed ^ 0x111, changes);
      const denAngle = TAU_RAD * share(streamOf(huntSeed, 0x64656e30, 0));
      return { placeM, gatherBM: placeM,
        gatherAM: openNear(ground, addVec3(placeM, [HUNT_DEN_M * cos(denAngle), HUNT_DEN_M * sin(denAngle), 0]), 7, huntSeed ^ 0x444, changes),
        afterPlaceAM: caught ? placeM : openNear(ground, mixVec3(placeM, unraised(homeOf(hunter).centerM), 0.35), 140, huntSeed ^ 0x333, changes),
        afterPlaceBM: openNear(ground, addVec3(placeM, turnFlatVec3([150, 0, 0], denAngle + 0.5 * TAU_RAD)), 90, huntSeed ^ 0x222, changes) };
    }, hunter, victim);
  };
  const safeDays = Math.max(4, Math.floor(0.17 * days)), turnDays = (days - safeDays - 2) / Math.max(1, prey.length);
  prey.forEach((victim, turn) => {
    const wanted = Math.max(earliestDay(victim), Math.floor(safeDays + 1 + (turn + 0.8) * turnDays));
    let hunt: ScheduledMeeting | undefined;
    for (let day = wanted; day < days - 1 && !hunt; day++) hunt = huntOn(victim, day, streamOf(streamOf(yearSeed ^ 0x4117, 0x68756e74, turn), 0x6b696c6c, day), true);
    fates.set(victim.id.key, hunt ? { at: hunt.end, cause: 'hunted', meeting: hunt } : { at: at(days - 1, 0.1), cause: 'winter', meeting: null });
  });
  const eaten = holders.filter(h => hunters.some(p => p.pop.record.needs.preyIds.includes(h.pop.record.id)));
  for (let turn = 0; eaten.length && turn < 2 * Math.max(1, prey.length); turn++) {
    const missSeed = streamOf(yearSeed ^ 0x4117, 0x6d697373, turn), day = Math.min(days - 2, Math.floor(safeDays + 1 + (turn * 0.5 + 0.15) * turnDays));
    huntOn(eaten[(missSeed >>> 0) % eaten.length]!, day, missSeed, false);
  }

  const meet = (kind: 'mating' | 'market' | 'quarrel', id: string, meetSeed: number, day: number, partShare: number, a: Holder, b: Holder, spreadM: number, outcome: ScheduledMeeting['outcome']) => {
    const { start, end } = spanOf(a, kind, day, partShare, 0.4);
    if (!there(a, start, end) || !there(b, start, end) || a.pop === b.pop && a.group === b.group) return;
    const changes = store.activeAt(start);
    const market = kind === 'market' ? changes.filter(c => c.kind === 'market').at(-1) : undefined;
    const goods = (h: Holder) => h.pop.record.trade.goods.slice(0, 2);
    add({ id, kind, seed: meetSeed, start, end,
      sideA: side(a, ROLES[kind][0]), sideB: side(b, ROLES[kind][1]), outcome,
      goods: kind === 'market' ? market?.goods ?? [...new Set([...goods(a), ...goods(b)])] : [] }, () => {
      const [homeA, homeB] = [homeOf(a), homeOf(b)];
      const placeM = market ? ground.on(market.placeM[0], market.placeM[1]) : openNear(ground, mixVec3(unraised(homeA.centerM), unraised(homeB.centerM), 0.5), spreadM, meetSeed ^ 0x44, changes);
      const angle = TAU_RAD * share(streamOf(meetSeed, 0x61786973, 0)), axis: Vec3M = [cos(angle), sin(angle), 0];
      const camp = (h: Holder, sign: number) => ground.on(...flat(addVec3(placeM, axis, sign * CAMP_SPACINGS * h.pop.record.body.spacingM)));
      return { placeM, gatherAM: camp(a, -1), gatherBM: camp(b, 1),
        afterPlaceAM: openNear(ground, homeA.centerM, homeA.radiusM * 0.45, meetSeed ^ 0x45, changes),
        afterPlaceBM: openNear(ground, homeB.centerM, homeB.radiusM * 0.45, meetSeed ^ 0x46, changes) };
    }, a, b);
  };
  for (const pop of populations) {
    if (!pop.groupCount) continue;
    const { id, cycle, bonds } = pop.record, speciesSeed = byName(yearSeed, 'species', id), grown = holders.filter(h => h.pop === pop && adult(h));
    const males = grown.filter(h => !female(h)), females = grown.filter(female), mateDay = Math.floor(((cycle.breedingYearShare + 0.45) % 1) * days);
    for (let pair = 0; pair < Math.min(pop.groupCount, males.length, females.length); pair++) {
      const pairSeed = streamOf(speciesSeed, 0x6d617465, pair), male = males[(pairSeed >>> 0) % males.length]!;
      const mate = females.find(f => f.group !== male.group);
      if (mate) meet('mating', `mating:${id}:${year}:${pair}`, pairSeed, Math.max(1, Math.min(days - 2, mateDay + pair * 2)), 0.35, male, mate, 180, ((pairSeed >>> 8) & 3) === 0 ? 'parted' : 'paired');
    }
    const first = (group: number, from = pop) => holders.find(h => h.pop === from && h.group === group && adult(h) && !fates.has(h.id.key));
    if (bonds.territorial && pop.groupCount > 1) for (let n = 0; n < 2; n++) {
      const [a, b] = [first(n % pop.groupCount), first((n + 1) % pop.groupCount)];
      if (a && b) meet('quarrel', `quarrel:${id}:${year}:${n}`, streamOf(speciesSeed, 0x71756172, n), Math.floor(days * (0.3 + 0.35 * n)), 0.58, a, b, 140, 'yielded');
    }
    const { trade } = pop.record;
    if (!(trade.marketEveryDays > 0 && trade.goods.length)) continue;
    const partner = pop.groupCount > 1 ? pop : populations.find(p => p !== pop && p.groupCount > 0 && p.record.trade.marketEveryDays > 0 && p.record.trade.goods.length > 0);
    if (partner) for (let turn = 1; turn * Math.max(2, trade.marketEveryDays) < days - 1; turn++) {
      const day = turn * Math.max(2, trade.marketEveryDays), group = turn % pop.groupCount;
      const [a, b] = [first(group), first(partner === pop ? (group + 1) % pop.groupCount : 0, partner)];
      if (a && b) meet('market', `market:${id}:${year}:${day}`, streamOf(speciesSeed, 0x6d726b74, day), day, trade.marketDayShare, a, b, 120, 'traded');
    }
  }

  const removed = (id: BeingId) => store.firstRemoval(id.key);
  const kept = meetings.filter(m => [m.sideA, m.sideB].every(({ beingId }) => { const gone = removed(beingId); return gone === null || gone > m.start; }));
  kept.sort((a, b) => a.start !== b.start ? a.start < b.start ? -1 : 1 : a.id < b.id ? -1 : 1);
  const standing = new Set(kept), born = new Map(births.map(b => [b.id.key, b.at])), deaths: DeathEntry[] = [], places = new Map<string, SlotYearHolder>();
  const yearFrom = firstDay * daySteps, yearUntil = grid.firstDay(year + 1n) * daySteps;
  for (const h of holders) {
    const fate = fates.get(h.id.key), gone = removed(h.id), hunt = fate?.meeting && standing.has(fate.meeting) ? fate.meeting : null;
    const taken = gone !== null && gone < (fate?.at ?? yearUntil);
    const until = taken ? gone : fate?.at ?? null;
    if (until !== null && until >= yearFrom) deaths.push(taken ? { id: h.id, at: until, cause: 'change', meetingId: null, hunterId: null } :
      { id: h.id, at: until, cause: fate!.cause === 'hunted' && !hunt ? 'sickness' : fate!.cause, meetingId: hunt?.id ?? null, hunterId: hunt?.sideA.beingId ?? null });
    places.set(slotMapKey(h.pop.record.id, h.group, h.slot), { id: h.id, from: born.get(h.id.key) ?? null, until, huntedAt: hunt });
  }
  return { year, births, deaths, meetings: kept, holders: places, drawsUsed };
}

type Held = Pick<ScheduledMeeting, 'placeM' | 'gatherAM' | 'gatherBM' | 'afterPlaceAM' | 'afterPlaceBM'>;
const flat = (v: Vec3M): [number, number] => [v[0], v[1]];
const ROLES = { mating: ['suitor', 'mate'], market: ['seller', 'buyer'], quarrel: ['challenger', 'rival'] } as const;
