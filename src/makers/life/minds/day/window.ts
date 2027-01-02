import { cos, sin } from '../../../../core/math/det';
import { SECOND, words, type Moment } from '../../../../universe/time/clock';
import { floorDiv } from './grid';
import { byName } from '../../../../core/random/chain';
import { streamOf } from '../../../../core/stream/index';
import type { DrinkingPlace, PlaceHappening, PlaceWay } from '../faces';
import {
  TAU_RAD,
  addVec3,
  clampScalar,
  hypot2,
  lengthVec3,
  travelDurationS,
  ZERO_VEC3,
  type Vec3M,
} from '../math';
import type { ScheduledMeeting } from './meetings';
import { blocksOf } from '../open-ground';
import { seatOnGroundM } from '../places';
import type { MindActivity, MindRecord } from '../record';
import type { MindChange } from '../memory/store';
import type { MindWorld } from '../world';
import { groupHomeOf, groupYawRad, slotMapKey, type YearBook } from './year-book';
import { slotsInGroup, type SpeciesPopulation } from '../yield';
import { drinkingPlaceOf } from './drinking';

const GRAZE_CREEP_MPS = 0.045;

export interface GroupWindowPlan {
  readonly speciesId: string;
  readonly kindSeed: number;
  readonly groupIndex: number;
  readonly windowNumber: bigint;
  readonly start: Moment;
  readonly end: Moment;
  readonly durationS: number;
  readonly fromM: Vec3M;
  readonly toM: Vec3M;
  readonly route: PlaceWay;
  readonly cruiseSpeedMps: number;
  readonly travelDurationS: number;
  readonly creepVelocityMps: Vec3M;
  readonly stayActivity: MindActivity;
  readonly waterStop?: DrinkingPlace;
  readonly reason: string;
  readonly meeting: ScheduledMeeting | null;
  readonly meetingSide: 'A' | 'B' | null;
  readonly seatsBeforeM: readonly Vec3M[];
  readonly seatsNowM: readonly Vec3M[];
  readonly happenings: readonly PlaceHappening[];
  readonly activeChanges: readonly MindChange[];
}

export const kindSeedOf = (regionSeed: number, speciesId: string): number => byName(regionSeed >>> 0, 'species', speciesId);

export function windowSeedOf(kindSeed: number, groupIndex: number, windowNumber: bigint, salt: number): number {
  const [wLo, wHi] = words(windowNumber);
  return streamOf(streamOf(streamOf(kindSeed ^ salt, 0x6777696e, groupIndex), 0x776e6c6f, wLo), 0x776e6869, wHi);
}

export function windowChance(seed: number, index: number): number {
  return (streamOf(seed >>> 0, 0x7763686e, index) >>> 0) / 4294967296;
}

function isWindowActivePart(record: MindRecord, partInDay: number): boolean {
  const total = record.cycle.windowsPerDay;
  const share = (partInDay + 0.5) / total;
  if (share < record.cycle.activeDayShare[0] || share > record.cycle.activeDayShare[1]) {
    return false;
  }
  if (record.cycle.restMidday && Math.abs(share - 0.5) < (1.05 / total)) {
    return false;
  }
  return true;
}

function findMeetingForGroup(
  yearBook: YearBook,
  speciesId: string,
  groupIndex: number,
  from: Moment,
  until: Moment,
): { meeting: ScheduledMeeting; side: 'A' | 'B' } | null {
  for (const meeting of yearBook.meetings) {
    if (meeting.start < from || meeting.start >= until) continue;
    if (meeting.sideA.speciesId === speciesId && meeting.sideA.groupIndex === groupIndex) {
      return { meeting, side: 'A' };
    }
    if (meeting.sideB.speciesId === speciesId && meeting.sideB.groupIndex === groupIndex) {
      return { meeting, side: 'B' };
    }
  }
  return null;
}

function pickScoredAnchorM(
  world: MindWorld,
  record: MindRecord,
  groupIndex: number,
  groupCount: number,
  anchorNumber: bigint,
  changes: readonly MindChange[],
  happenings: readonly PlaceHappening[],
  wantShelter: boolean,
): { pointM: Vec3M; whySuffix: string } {
  const { seed: regionSeed, ground } = world;
  if (wantShelter) {
    const shelters = changes.filter(c => c.kind === 'shelter');
    if (shelters.length > 0) {
      const chosen = shelters[shelters.length - 1]!;
      if (chosen.kind === 'shelter' && ground.isOpenAt(chosen.placeM[0], chosen.placeM[1], changes)) {
        return {
          pointM: [chosen.placeM[0], chosen.placeM[1], ground.face.heightM(chosen.placeM[0], chosen.placeM[1])],
          whySuffix: chosen.label ? `at ${chosen.label}` : 'at visitor shelter',
        };
      }
    }
  }

  const home = groupHomeOf(world, record, groupIndex, groupCount);
  const seed = windowSeedOf(kindSeedOf(regionSeed, record.id), groupIndex, anchorNumber, 0x101);
  let bestScore = -1e9;
  let bestPoint: Vec3M = home.centerM;
  let bestWhy = '';

  const lures = changes.filter(c => c.kind === 'lure');
  for (let i = 0; i < lures.length; i++) {
    const lure = lures[i]!;
    if (lure.kind !== 'lure') continue;
    const distFromHome = hypot2(lure.placeM[0] - home.centerM[0], lure.placeM[1] - home.centerM[1]);
    if (distFromHome <= home.radiusM * 1.5 && ground.isOpenAt(lure.placeM[0], lure.placeM[1], changes)) {
      const z = ground.face.heightM(lure.placeM[0], lure.placeM[1]);
      const score = 2.0 + lure.yieldBoost;
      if (score > bestScore) {
        bestScore = score;
        bestPoint = [lure.placeM[0], lure.placeM[1], z];
        bestWhy = lure.label ? `drawn to ${lure.label}` : 'drawn to placed food lure';
      }
    }
  }

  const feeds = record.needs.diet === 'graze' || record.needs.diet === 'forage';
  // source: OURS, no place can score higher than this, so the first that does is the best of all: the food of even ground, every bloom at its middle and the lowest shelter
  const bestOfAll = feeds && (!ground.face.feedsEvenly || lures.length) ? Infinity
    : (feeds ? 1 : 0.5) + happenings.reduce((sum, hap) => hap.kind === 'bloom' ? sum + 1.4 * Math.max(0, hap.strength) : sum, 0) + (wantShelter ? 0.8 : 0);
  for (let attempt = 0; attempt < 32 && bestScore < bestOfAll; attempt++) {
    const angle = TAU_RAD * windowChance(seed, attempt * 2);
    const radius = home.radiusM * Math.sqrt(windowChance(seed, attempt * 2 + 1));
    const x = home.centerM[0] + radius * cos(angle);
    const y = home.centerM[1] + radius * sin(angle);
    if (!ground.isOpenAt(x, y, changes)) continue;

    let score = feeds
      ? ground.foodAt(x, y, changes)
      : 0.5;
    let note = '';

    for (const hap of happenings) {
      const d = hypot2(x - hap.placeM[0], y - hap.placeM[1]);
      if (hap.kind === 'danger' && d < hap.radiusM + record.fears.fleeRadiusM) {
        score -= 5.0 * hap.strength;
      } else if (hap.kind === 'bloom' && d < hap.radiusM) {
        score += 1.4 * hap.strength * (1 - d / Math.max(1, hap.radiusM));
        note = `feeding in ${hap.label}`;
      }
    }

    for (const ch of changes) {
      if (ch.kind === 'scare') {
        const d = hypot2(x - ch.placeM[0], y - ch.placeM[1]);
        if (d < ch.radiusM + record.fears.fleeRadiusM) {
          score -= 4.0;
        }
      }
    }

    if (wantShelter) {
      const z = ground.face.heightM(x, y);
      score += clampScalar((30 - z) / 80, -0.5, 0.8);
    }

    if (score > bestScore) {
      bestScore = score;
      bestPoint = [x, y, ground.face.heightM(x, y)];
      if (note) bestWhy = note;
    }
  }

  return { pointM: bestPoint, whySuffix: bestWhy };
}

function windowEndPlaceM(
  world: MindWorld,
  record: MindRecord,
  groupIndex: number,
  groupCount: number,
  windowNumber: bigint,
  yearBook: YearBook,
): { anchorM: Vec3M; endM: Vec3M; stayActivity: MindActivity; waterStop?: DrinkingPlace; reason: string; meetingHit: { meeting: ScheduledMeeting; side: 'A' | 'B' } | null } {
  const { grid, climate } = world, parts = record.cycle.windowsPerDay;
  const windowStart = grid.windowStart(windowNumber, parts), windowEnd = grid.windowStart(windowNumber + 1n, parts);
  const meetingHit = findMeetingForGroup(yearBook, record.id, groupIndex, windowStart, windowEnd);
  const changes = world.store.activeAt(windowStart);
  const happenings = world.happenings.between(windowStart, windowEnd);
  const home = groupHomeOf(world, record, groupIndex, groupCount);
  const midMoment = windowStart + (windowEnd - windowStart) / 2n;
  const reading = climate.at(home.centerM[0], home.centerM[1], midMoment);

  if (meetingHit) {
    const { meeting, side } = meetingHit;
    const afterM = side === 'A' ? meeting.afterPlaceAM : meeting.afterPlaceBM;
    const activityMap: Record<ScheduledMeeting['kind'], MindActivity> = {
      hunt: 'hunt',
      mating: 'mate',
      market: 'trade',
      quarrel: 'quarrel',
    };
    const partnerSpecies = side === 'A' ? meeting.sideB.speciesId : meeting.sideA.speciesId;
    const reasonText = meeting.kind === 'hunt'
      ? (side === 'A' ? `hunting ${partnerSpecies} (${meeting.outcome})` : `fleeing ${partnerSpecies} hunt (${meeting.outcome})`)
      : meeting.kind === 'market'
        ? `trading ${meeting.goods.join(', ')} at market`
        : meeting.kind === 'mating'
          ? `courting mate (${meeting.outcome})`
          : `border quarrel (${meeting.outcome})`;
    return {
      anchorM: side === 'A' ? meeting.gatherAM : meeting.gatherBM,
      endM: afterM,
      stayActivity: activityMap[meeting.kind],
      reason: reasonText,
      meetingHit,
    };
  }

  const totalParts = BigInt(record.cycle.windowsPerDay);
  const dayNumber = floorDiv(windowNumber, totalParts);
  const partInDay = Number(windowNumber - dayNumber * totalParts);

  const stormHappening = happenings.find(h => h.kind === 'storm' || h.kind === 'frost');
  const dangerHappening = happenings.find(h => h.kind === 'danger');
  const rainStorm = reading.rainMmPerDay >= record.fears.stormRainMmPerDay;
  const coldOrHot = reading.kelvin < record.needs.warmthRangeK[0] || reading.kelvin > record.needs.warmthRangeK[1];

  if (stormHappening || rainStorm || coldOrHot) {
    const restAnchorNum = dayNumber * totalParts;
    const { pointM, whySuffix } = pickScoredAnchorM(
      world, record, groupIndex, groupCount, restAnchorNum, changes, happenings, true,
    );
    const causeWord = stormHappening
      ? `sheltering from ${stormHappening.label}`
      : rainStorm
        ? `sheltering from heavy rain (${reading.rainMmPerDay.toFixed(0)} mm/day)`
        : `sheltering from extreme temperature (${reading.kelvin.toFixed(0)} K)`;
    return {
      anchorM: pointM,
      endM: pointM,
      stayActivity: 'shelter',
      reason: whySuffix ? `${causeWord} ${whySuffix}` : causeWord,
      meetingHit: null,
    };
  }

  if (!isWindowActivePart(record, partInDay)) {
    // source: shared nocturnal & midday bedding anchor indexing (OLD-exact-minds herd.rs::anchor)
    const campAnchorNum = partInDay >= Math.floor(record.cycle.windowsPerDay * 0.8)
      ? (dayNumber + 1n) * totalParts
      : partInDay <= Math.floor(record.cycle.windowsPerDay * 0.2)
        ? dayNumber * totalParts
        : dayNumber * totalParts + BigInt(Math.floor(record.cycle.windowsPerDay * 0.4));
    const { pointM } = pickScoredAnchorM(
      world, record, groupIndex, groupCount, campAnchorNum, changes, happenings, false,
    );
    const timeWord = Math.abs((partInDay + 0.5) / record.cycle.windowsPerDay - 0.5) < 0.15 ? 'midday rest' : 'night rest';
    return {
      anchorM: pointM,
      endM: pointM,
      stayActivity: 'rest',
      reason: `${timeWord} (${reading.kelvin.toFixed(0)} K, daylight ${reading.daylightShare.toFixed(2)})`,
      meetingHit: null,
    };
  }

  if (record.body.medium === 'ground' && !dangerHappening && world.ground.face.drinkingPlaces) {
    const activeParts = Array.from({ length: parts }, (_, part) => part).filter(part => isWindowActivePart(record, part));
    const waterStop = drinkingPlaceOf(world.ground, home, midMoment, changes, partInDay, activeParts, record.needs.waterShare);
    if (waterStop) {
      const pointM = world.ground.on(...waterStop.bankM);
      return { anchorM: pointM, endM: pointM, stayActivity: 'rest', waterStop, reason: `drinking at ${waterStop.name}`, meetingHit: null };
    }
  }

  const { pointM, whySuffix } = pickScoredAnchorM(
    world, record, groupIndex, groupCount, windowNumber, changes, happenings, false,
  );
  const actVerb = record.needs.diet === 'craft'
    ? `working ${record.trade.craft ?? 'craft'}`
    : record.needs.diet === 'hunt'
      ? 'patrolling hunting range'
      : record.needs.diet === 'forage'
        ? 'foraging undergrowth'
        : 'grazing open pasture';
  const extra = dangerHappening
    ? `avoiding ${dangerHappening.label}`
    : whySuffix || `yield ${reading.yieldKgCm2Yr.toFixed(2)}, ${reading.kelvin.toFixed(0)} K`;
  return {
    anchorM: pointM,
    endM: pointM,
    stayActivity: 'feed',
    reason: `${actVerb} (${extra})`,
    meetingHit: null,
  };
}

function computeGroupSeatsM(
  world: MindWorld,
  record: MindRecord,
  groupIndex: number,
  slotsCount: number,
  windowEnd: Moment,
  yearBook: YearBook,
): Vec3M[] {
  const yawRad = groupYawRad(world, record.id, groupIndex);
  const ownSeat = (slot: number) => seatOnGroundM(slot, record.body.spacingM, yawRad);

  const birthByKey = new Map(yearBook.births.map(b => [b.id.key, b]));
  const seats: Vec3M[] = [];
  for (let slot = 0; slot < slotsCount; slot++) {
    const holder = yearBook.holders.get(slotMapKey(record.id, groupIndex, slot));
    if (holder && yearBook.year - holder.id.bornYear < BigInt(Math.max(1, record.bonds.careYears))) {
      const birth = birthByKey.get(holder.id.key);
      if (birth?.mother) {
        const motherHolder = yearBook.holders.get(slotMapKey(record.id, groupIndex, birth.mother.slotIndex));
        if (motherHolder && motherHolder.id.key === birth.mother.key && (motherHolder.until === null || motherHolder.until > windowEnd)) {
          const sideSign = slot % 2 === 0 ? 1 : -1;
          seats.push(addVec3(ownSeat(birth.mother.slotIndex), [-0.45, 1.15 * sideSign, 0]));
          continue;
        }
      }
    }
    seats.push(ownSeat(slot));
  }
  return seats;
}

export function buildGroupWindowPlan(
  world: MindWorld,
  pop: SpeciesPopulation,
  groupIndex: number,
  windowNumber: bigint,
  bookOf: (time: Moment) => YearBook,
): GroupWindowPlan {
  const { record, groupCount } = pop;
  const slotsPerGroup = slotsInGroup(pop, groupIndex);
  const { seed: regionSeed, grid, ground, store } = world;
  const parts = record.cycle.windowsPerDay;
  const start = grid.windowStart(windowNumber, parts);
  const end = grid.windowStart(windowNumber + 1n, parts);
  const durationS = Number(end - start) / Number(SECOND);
  const yearBookNow = bookOf(start);
  const yearBookPrev = bookOf(grid.windowStart(windowNumber - 1n, parts));
  const prev = windowEndPlaceM(world, record, groupIndex, groupCount, windowNumber - 1n, yearBookPrev);
  const curr = windowEndPlaceM(world, record, groupIndex, groupCount, windowNumber, yearBookNow);

  const activeChanges = store.activeAt(start);
  const happenings = world.happenings.between(start, end);

  const kindSeed = kindSeedOf(regionSeed, record.id), creepSeed = windowSeedOf(kindSeed, groupIndex, windowNumber, 0x303);
  const creepAngle = TAU_RAD * windowChance(creepSeed, 1);
  let creepVelocityMps = curr.stayActivity === 'feed' && record.needs.diet !== 'craft' && curr.meetingHit === null
    ? ([cos(creepAngle) * GRAZE_CREEP_MPS, sin(creepAngle) * GRAZE_CREEP_MPS, 0] as Vec3M)
    : ZERO_VEC3;

  const arrivalTargetS = durationS * 0.34;
  if (lengthVec3(creepVelocityMps) > 0) {
    const startOfCreep = addVec3(curr.anchorM, creepVelocityMps, -(durationS - arrivalTargetS));
    if (!ground.isOpenAt(startOfCreep[0], startOfCreep[1], activeChanges)) {
      creepVelocityMps = ZERO_VEC3;
    }
  }

  const routeGoalM = addVec3(curr.anchorM, creepVelocityMps, -(durationS - arrivalTargetS));
  const route = world.ways.between(prev.endM, routeGoalM, blocksOf(activeChanges));
  const minSpeedNeeded = route.lengthM / Math.max(30, arrivalTargetS - 40);
  const cruiseSpeedMps = Math.max(record.body.cruiseSpeedMps, Math.min(record.body.topSpeedMps * 0.9, minSpeedNeeded));
  const walkDurationS = route.lengthM < 1.5 ? 0 : travelDurationS(route.lengthM, cruiseSpeedMps);

  const seatsBeforeM = computeGroupSeatsM(world, record, groupIndex, slotsPerGroup, start, yearBookPrev);
  const seatsNowM = computeGroupSeatsM(world, record, groupIndex, slotsPerGroup, end, yearBookNow);

  return {
    speciesId: record.id,
    kindSeed,
    groupIndex,
    windowNumber,
    start,
    end,
    durationS,
    fromM: prev.endM,
    toM: curr.anchorM,
    route,
    cruiseSpeedMps,
    travelDurationS: walkDurationS,
    creepVelocityMps,
    stayActivity: curr.stayActivity,
    ...curr.waterStop && { waterStop: curr.waterStop },
    reason: curr.reason,
    meeting: curr.meetingHit?.meeting ?? null,
    meetingSide: curr.meetingHit?.side ?? null,
    seatsBeforeM,
    seatsNowM,
    happenings,
    activeChanges,
  };
}
