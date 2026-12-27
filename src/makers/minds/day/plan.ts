import { cos, sin } from '../../../universe/det';
import { SECOND, words, type Moment } from '../../../universe/time/clock';
import { floorDiv } from './grid';
import { byName } from '../../../core/chain';
import { streamOf } from '../../../core/stream/index';
import type { PlaceHappening, PlaceWay } from '../faces';
import {
  TAU_RAD,
  addVec3,
  clampScalar,
  easeQuintic,
  goneDistanceM,
  goneSpeedMps,
  hypot2,
  lengthVec3,
  mixVec3,
  scaleVec3,
  smoothStep,
  subVec3,
  travelDurationS,
  turnFlatVec3,
  unitFlatVec3,
  ZERO_VEC3,
  type Vec3M,
} from '../math';
import { walkFromMeeting, type ScheduledMeeting, type SolvedMeeting } from './meetings';
import { blocksOf, type OpenGround } from '../open-ground';
import { seatOnGroundM } from '../places';
import type { MindActivity, MindRecord } from '../record';
import type { MindChange } from '../store';
import type { MindWorld } from '../world';
import { groupHomeOf, groupYawRad, slotMapKey, type YearBook } from './year-book';
import type { SpeciesPopulation } from '../yield';

// source: 16 s per grazing bout, 0.045 m/s herd creep speed during grazing stays (OLD-exact-minds herd.rs)
export const FEED_BOUT_S = 16.0;
const GRAZE_CREEP_MPS = 0.045;

export interface PlainMemberState {
  readonly positionM: Vec3M;
  readonly velocityMps: Vec3M;
  readonly facingDir: Vec3M;
  readonly activity: MindActivity;
  readonly reason: string;
  readonly pieceStart: Moment;
  readonly pieceEnd: Moment;
}

export interface ClosedDayPiece {
  readonly start: Moment;
  readonly end: Moment;
  readonly activity: MindActivity;
  readonly reason: string;
  readonly fromM: Vec3M;
  readonly toM: Vec3M;
}

export interface GroupWindowPlan {
  readonly speciesId: string;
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
  readonly reason: string;
  readonly meeting: ScheduledMeeting | null;
  readonly meetingSide: 'A' | 'B' | null;
  readonly seatsBeforeM: readonly Vec3M[];
  readonly seatsNowM: readonly Vec3M[];
  readonly happenings: readonly PlaceHappening[];
  readonly activeChanges: readonly MindChange[];
}

function windowSeedOf(regionSeed: number, speciesId: string, groupIndex: number, windowNumber: bigint, salt: number): number {
  const sp = byName(regionSeed >>> 0, 'species', speciesId);
  const [wLo, wHi] = words(windowNumber);
  return streamOf(streamOf(streamOf(sp ^ salt, 0x6777696e, groupIndex), 0x776e6c6f, wLo), 0x776e6869, wHi);
}

function windowChance(seed: number, index: number): number {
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
  const seed = windowSeedOf(regionSeed, record.id, groupIndex, anchorNumber, 0x101);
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

  for (let attempt = 0; attempt < 32; attempt++) {
    const angle = TAU_RAD * windowChance(seed, attempt * 2);
    const radius = home.radiusM * Math.sqrt(windowChance(seed, attempt * 2 + 1));
    const x = home.centerM[0] + radius * cos(angle);
    const y = home.centerM[1] + radius * sin(angle);
    if (!ground.isOpenAt(x, y, changes)) continue;

    let score = record.needs.diet === 'graze' || record.needs.diet === 'forage'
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
): { anchorM: Vec3M; endM: Vec3M; stayActivity: MindActivity; reason: string; meetingHit: { meeting: ScheduledMeeting; side: 'A' | 'B' } | null } {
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

export function buildGroupWindowPlan(world: MindWorld, pop: SpeciesPopulation, groupIndex: number, windowNumber: bigint, bookOf: (time: Moment) => YearBook): GroupWindowPlan {
  const { record, groupCount, slotsPerGroup } = pop, { seed: regionSeed, grid, ground, store } = world, parts = record.cycle.windowsPerDay;
  const start = grid.windowStart(windowNumber, parts), end = grid.windowStart(windowNumber + 1n, parts);
  const durationS = Number(end - start) / Number(SECOND);
  const yearBookNow = bookOf(start), yearBookPrev = bookOf(grid.windowStart(windowNumber - 1n, parts));
  const prev = windowEndPlaceM(world, record, groupIndex, groupCount, windowNumber - 1n, yearBookPrev);
  const curr = windowEndPlaceM(world, record, groupIndex, groupCount, windowNumber, yearBookNow);

  const activeChanges = store.activeAt(start);
  const happenings = world.happenings.between(start, end);

  const creepSeed = windowSeedOf(regionSeed, record.id, groupIndex, windowNumber, 0x303);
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
    reason: curr.reason,
    meeting: curr.meetingHit?.meeting ?? null,
    meetingSide: curr.meetingHit?.side ?? null,
    seatsBeforeM,
    seatsNowM,
    happenings,
    activeChanges,
  };
}

function memberLagAndBoutPhase(regionSeed: number, plan: GroupWindowPlan, slotIndex: number): { lagS: number; boutPhaseS: number } {
  const seed = windowSeedOf(regionSeed, plan.speciesId, plan.groupIndex, plan.windowNumber, 9000 + slotIndex);
  return {
    lagS: 12.0 * windowChance(seed, 1),
    boutPhaseS: FEED_BOUT_S * windowChance(seed, 2),
  };
}

function feedingBiteOffsetM(
  regionSeed: number,
  plan: GroupWindowPlan,
  slotIndex: number,
  boutIndex: number,
  boutPhaseS: number,
  ground: OpenGround,
): Vec3M {
  const slotSeed = windowSeedOf(regionSeed, plan.speciesId, plan.groupIndex, plan.windowNumber, 7000 + slotIndex);
  const pauseLook = windowChance(slotSeed, boutIndex * 2) < 0.26;
  const effectiveBout = pauseLook ? boutIndex - 1 : boutIndex;
  const boutTimeS = effectiveBout * FEED_BOUT_S + boutPhaseS;
  const arriveEndS = plan.travelDurationS + 14;
  if (boutTimeS < arriveEndS) {
    return scaleVec3(plan.creepVelocityMps, -(plan.durationS - arriveEndS));
  }
  if (boutTimeS > plan.durationS - 30) {
    return ZERO_VEC3;
  }
  const creepBase = scaleVec3(plan.creepVelocityMps, boutTimeS - plan.durationS);
  let bestFood = -1;
  let bestDelta = ZERO_VEC3;
  for (let cand = 0; cand < 3; cand++) {
    const k = streamOf(slotSeed ^ 0xb17e, 0x62697465, effectiveBout * 4 + cand);
    const angle = TAU_RAD * (((k >>> 0) / 4294967296));
    const r = 0.85 * Math.sqrt((streamOf(k, 0x62726164, cand) >>> 0) / 4294967296);
    const delta: Vec3M = [r * cos(angle), r * sin(angle), 0];
    const probe = addVec3(addVec3(plan.toM, creepBase), delta);
    const food = ground.foodAt(probe[0], probe[1], plan.activeChanges);
    if (food > bestFood) {
      bestFood = food;
      bestDelta = delta;
    }
  }
  return addVec3(creepBase, bestDelta);
}

export function memberActivityAt(
  regionSeed: number,
  plan: GroupWindowPlan,
  slotIndex: number,
  time: Moment,
): { activity: MindActivity; reason: string; pieceStart: Moment; pieceEnd: Moment } {
  const { lagS } = memberLagAndBoutPhase(regionSeed, plan, slotIndex);
  const lagSteps = BigInt(Math.round(lagS * 1000)) * SECOND / 1000n;
  const travelSteps = BigInt(Math.round(plan.travelDurationS * 1000)) * SECOND / 1000n;
  const arriveMoment = plan.start + lagSteps + travelSteps;

  if (plan.meeting) {
    if (time >= plan.meeting.start && time <= plan.meeting.end) {
      return {
        activity: plan.stayActivity,
        reason: plan.reason,
        pieceStart: plan.meeting.start,
        pieceEnd: plan.meeting.end,
      };
    }
    if (time > plan.meeting.end) {
      return {
        activity: 'rest',
        reason: `regrouping after ${plan.meeting.kind}`,
        pieceStart: plan.meeting.end,
        pieceEnd: plan.end,
      };
    }
  }

  if (plan.travelDurationS > 0 && time >= plan.start + lagSteps && time < arriveMoment) {
    const travelEnd = plan.meeting && plan.meeting.start < arriveMoment ? plan.meeting.start : arriveMoment;
    if (time < travelEnd) {
      return {
        activity: 'travel',
        reason: `moving toward ${plan.stayActivity} ground (${plan.reason})`,
        pieceStart: plan.start + lagSteps,
        pieceEnd: travelEnd,
      };
    }
  }

  const stayStart = plan.travelDurationS > 0 && time >= arriveMoment ? arriveMoment : plan.start;
  const stayEnd = plan.meeting ? plan.meeting.start : plan.end;
  return {
    activity: plan.stayActivity,
    reason: plan.reason,
    pieceStart: stayStart,
    pieceEnd: stayEnd > stayStart ? stayEnd : plan.end,
  };
}

export function memberPlainAt(
  regionSeed: number,
  plan: GroupWindowPlan,
  slotIndex: number,
  time: Moment,
  ground: OpenGround,
  resolveMeeting: (meeting: ScheduledMeeting) => SolvedMeeting,
): PlainMemberState {
  const elapsedS = clampScalar(Number(time - plan.start) / Number(SECOND), 0, plan.durationS);
  const seat0 = plan.seatsBeforeM[slotIndex] ?? ZERO_VEC3;
  const seat1 = plan.seatsNowM[slotIndex] ?? ZERO_VEC3;
  const { lagS, boutPhaseS } = memberLagAndBoutPhase(regionSeed, plan, slotIndex);
  const meta = memberActivityAt(regionSeed, plan, slotIndex, time);

  if (plan.meeting && plan.meetingSide) {
    const meetStartS = Number(plan.meeting.start - plan.start) / Number(SECOND);
    const meetEndS = Number(plan.meeting.end - plan.start) / Number(SECOND);
    const afterBase = plan.meetingSide === 'A' ? plan.meeting.afterPlaceAM : plan.meeting.afterPlaceBM;

    if (elapsedS >= meetStartS) {
      const solved = resolveMeeting(plan.meeting), inside = solved.stateAt(plan.meetingSide, slotIndex, time);
      const { positionM, velocityMps } = elapsedS < meetEndS ? inside :
        walkFromMeeting(inside, addVec3(afterBase, seat1), elapsedS - meetEndS, plan.durationS - meetEndS, plan.cruiseSpeedMps);
      return {
        positionM: [positionM[0], positionM[1], ground.face.heightM(positionM[0], positionM[1])],
        velocityMps,
        facingDir: unitFlatVec3(lengthVec3(velocityMps) > 0.08 ? velocityMps : subVec3(plan.meeting.placeM, positionM)),
        ...meta,
      };
    }
  }

  const startPos = addVec3(plan.fromM, seat0);
  const routeEnd = plan.route.readAtDistanceM(plan.route.lengthM);
  const arrivePos = addVec3(routeEnd.positionM, seat1);

  if (plan.route.lengthM < 20) {
    const direct = subVec3(arrivePos, startPos);
    const directLen = hypot2(direct[0], direct[1]);
    if (directLen > 1e-4) {
      const distDone = goneDistanceM(elapsedS - lagS, directLen, 0.9);
      if (distDone < directLen) {
        const share = distDone / directLen;
        const speed = goneSpeedMps(elapsedS - lagS, directLen, 0.9);
        const dir = unitFlatVec3(direct);
        const xy = mixVec3(startPos, arrivePos, share);
        return {
          positionM: [xy[0], xy[1], ground.face.heightM(xy[0], xy[1])],
          velocityMps: scaleVec3(dir, speed),
          facingDir: dir,
          ...meta,
        };
      }
    }
  } else {
    const distDone = goneDistanceM(elapsedS - lagS, plan.route.lengthM, plan.cruiseSpeedMps);
    if (distDone < plan.route.lengthM) {
      const along = plan.route.readAtDistanceM(distDone);
      const speed = goneSpeedMps(elapsedS - lagS, plan.route.lengthM, plan.cruiseSpeedMps);
      const share = distDone / plan.route.lengthM;
      const narrow = 1 - 0.35 * smoothStep(0, 0.2, share) * (1 - smoothStep(0.8, 1.0, share));
      const seatOffset = scaleVec3(mixVec3(seat0, seat1, easeQuintic(share)), narrow);
      const xy = addVec3(along.positionM, seatOffset);
      return {
        positionM: [xy[0], xy[1], ground.face.heightM(xy[0], xy[1])],
        velocityMps: scaleVec3(along.direction, speed),
        facingDir: along.direction,
        ...meta,
      };
    }
  }

  const standYawSeed = windowSeedOf(regionSeed, plan.speciesId, plan.groupIndex, plan.windowNumber, 9600 + slotIndex);
  const standFacing = plan.route.lengthM >= 20
    ? turnFlatVec3(routeEnd.direction, (windowChance(standYawSeed, 1) - 0.5) * 1.1)
    : ([cos(TAU_RAD * windowChance(standYawSeed, 2)), sin(TAU_RAD * windowChance(standYawSeed, 2)), 0] as Vec3M);

  if (plan.stayActivity !== 'feed' || elapsedS < lagS + plan.travelDurationS) {
    const base = elapsedS < lagS ? startPos : arrivePos;
    return {
      positionM: [base[0], base[1], ground.face.heightM(base[0], base[1])],
      velocityMps: ZERO_VEC3,
      facingDir: standFacing,
      ...meta,
    };
  }

  const boutCoord = (elapsedS - boutPhaseS) / FEED_BOUT_S;
  const boutIndex = Math.floor(boutCoord);
  const withinBoutS = (boutCoord - boutIndex) * FEED_BOUT_S;
  const biteA = feedingBiteOffsetM(regionSeed, plan, slotIndex, boutIndex - 1, boutPhaseS, ground);
  const biteB = feedingBiteOffsetM(regionSeed, plan, slotIndex, boutIndex, boutPhaseS, ground);
  const stepVec = subVec3(biteB, biteA);
  const stepDist = hypot2(stepVec[0], stepVec[1]);
  const goneShare = stepDist > 1e-6 ? goneDistanceM(withinBoutS, stepDist, 0.72) / stepDist : 1;
  const stepSpeed = stepDist > 1e-6 ? goneSpeedMps(withinBoutS, stepDist, 0.72) : 0;
  const stepDir = stepDist > 1e-6 ? unitFlatVec3(stepVec) : (lengthVec3(plan.creepVelocityMps) > 0 ? unitFlatVec3(plan.creepVelocityMps) : standFacing);
  const xy = addVec3(addVec3(plan.toM, seat1), mixVec3(biteA, biteB, goneShare));

  return {
    positionM: [xy[0], xy[1], ground.face.heightM(xy[0], xy[1])],
    velocityMps: addVec3(plan.creepVelocityMps, stepDir, stepSpeed),
    facingDir: stepDir,
    ...meta,
  };
}

export function closedPiecesOfWindow(plan: GroupWindowPlan): ClosedDayPiece[] {
  const pieces: ClosedDayPiece[] = [];
  const travelSteps = BigInt(Math.round(plan.travelDurationS * 1000)) * SECOND / 1000n;
  const arriveAt = plan.start + travelSteps;

  if (plan.travelDurationS > 0.5 && arriveAt < (plan.meeting ? plan.meeting.start : plan.end)) {
    pieces.push({
      start: plan.start,
      end: arriveAt,
      activity: 'travel',
      reason: `moving toward ${plan.stayActivity} ground (${plan.reason})`,
      fromM: plan.fromM,
      toM: plan.toM,
    });
  }

  const stayBegin = pieces.length > 0 ? arriveAt : plan.start;
  if (plan.meeting) {
    if (plan.meeting.start > stayBegin) {
      pieces.push({
        start: stayBegin,
        end: plan.meeting.start,
        activity: plan.stayActivity === 'hunt' || plan.stayActivity === 'mate' || plan.stayActivity === 'trade' || plan.stayActivity === 'quarrel' ? 'feed' : plan.stayActivity,
        reason: `gathering before ${plan.meeting.kind}`,
        fromM: plan.toM,
        toM: plan.meeting.placeM,
      });
    }
    const afterM = plan.meetingSide === 'A' ? plan.meeting.afterPlaceAM : plan.meeting.afterPlaceBM;
    pieces.push({
      start: plan.meeting.start,
      end: plan.meeting.end,
      activity: plan.stayActivity,
      reason: plan.reason,
      fromM: plan.meeting.placeM,
      toM: afterM,
    });
    if (plan.meeting.end < plan.end) {
      pieces.push({
        start: plan.meeting.end,
        end: plan.end,
        activity: 'rest',
        reason: `regrouping after ${plan.meeting.kind}`,
        fromM: afterM,
        toM: afterM,
      });
    }
  } else {
    pieces.push({
      start: stayBegin,
      end: plan.end,
      activity: plan.stayActivity,
      reason: plan.reason,
      fromM: plan.toM,
      toM: addVec3(plan.toM, plan.creepVelocityMps, Math.max(0, plan.durationS - plan.travelDurationS)),
    });
  }
  return pieces;
}
