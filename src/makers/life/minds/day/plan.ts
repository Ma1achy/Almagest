import { cos, sin } from '../../../../core/math/det';
import { SECOND, type Moment } from '../../../../universe/time/clock';
import { streamOf } from '../../../../core/stream/index';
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
  turnFlatVec3,
  unitFlatVec3,
  ZERO_VEC3,
  type Vec3M,
} from '../math';
import { walkFromMeeting, type ScheduledMeeting, type SolvedMeeting } from './meetings';
import type { OpenGround } from '../open-ground';
import type { MindActivity } from '../record';
import type { DrinkingPlace } from '../faces';
import { windowChance, windowSeedOf, type GroupWindowPlan } from './window';

// source: 16 s per grazing bout, 0.045 m/s herd creep speed during grazing stays (OLD-exact-minds herd.rs)
export const FEED_BOUT_S = 16.0;

export interface PlainMemberState {
  readonly positionM: Vec3M;
  readonly velocityMps: Vec3M;
  readonly facingDir: Vec3M;
}

export interface ClosedDayPiece {
  readonly start: Moment;
  readonly end: Moment;
  readonly activity: MindActivity;
  readonly waterStop?: DrinkingPlace;
  readonly reason: string;
  readonly fromM: Vec3M;
  readonly toM: Vec3M;
}

interface SlotHabits {
  readonly lagS: number;
  readonly boutPhaseS: number;
  readonly leavesM: Vec3M;
  readonly arrivesM: Vec3M;
  readonly standFacing: Vec3M;
  readonly bites: { readonly bout: number; readonly offsetM: Vec3M }[];
  standing?: { readonly baseM: Vec3M; readonly state: PlainMemberState };
  grazing?: { readonly bout: number; readonly fromS: number; readonly state: PlainMemberState };
}

// source: OURS, what a member keeps through a whole window is drawn once and not at each of thirty steps a second; a plan is made anew when its ground or its changes are
const habits = new WeakMap<GroupWindowPlan, SlotHabits[]>();

function habitsOf(plan: GroupWindowPlan, slotIndex: number): SlotHabits {
  let all = habits.get(plan);
  if (!all) habits.set(plan, all = []);
  return all[slotIndex] ??= drawHabits(plan, slotIndex);
}

function drawHabits(plan: GroupWindowPlan, slotIndex: number): SlotHabits {
  const seed = windowSeedOf(plan.kindSeed, plan.groupIndex, plan.windowNumber, 9000 + slotIndex);
  const yawSeed = windowSeedOf(plan.kindSeed, plan.groupIndex, plan.windowNumber, 9600 + slotIndex), yawRad = TAU_RAD * windowChance(yawSeed, 2);
  const end = plan.route.readAtDistanceM(plan.route.lengthM);
  return {
    lagS: 12.0 * windowChance(seed, 1),
    boutPhaseS: FEED_BOUT_S * windowChance(seed, 2),
    leavesM: addVec3(plan.fromM, plan.seatsBeforeM[slotIndex] ?? ZERO_VEC3),
    arrivesM: addVec3(end.positionM, plan.seatsNowM[slotIndex] ?? ZERO_VEC3),
    standFacing: plan.route.lengthM >= 20
      ? turnFlatVec3(end.direction, (windowChance(yawSeed, 1) - 0.5) * 1.1)
      : [cos(yawRad), sin(yawRad), 0],
    bites: [],
  };
}

function biteAt(plan: GroupWindowPlan, slotIndex: number, bout: number, ground: OpenGround): Vec3M {
  const { boutPhaseS, bites } = habitsOf(plan, slotIndex), known = bites.find(bite => bite.bout === bout);
  if (known) return known.offsetM;
  const offsetM = feedingBiteOffsetM(plan, slotIndex, bout, boutPhaseS, ground);
  if (bites.push({ bout, offsetM }) > 4) bites.shift();
  return offsetM;
}

function feedingBiteOffsetM(
  plan: GroupWindowPlan,
  slotIndex: number,
  boutIndex: number,
  boutPhaseS: number,
  ground: OpenGround,
): Vec3M {
  const slotSeed = windowSeedOf(plan.kindSeed, plan.groupIndex, plan.windowNumber, 7000 + slotIndex);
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
  plan: GroupWindowPlan,
  slotIndex: number,
  time: Moment,
): { activity: MindActivity; reason: string; pieceStart: Moment; pieceEnd: Moment } {
  const { lagS } = habitsOf(plan, slotIndex);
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
  plan: GroupWindowPlan,
  slotIndex: number,
  time: Moment,
  ground: OpenGround,
  resolveMeeting: (meeting: ScheduledMeeting) => SolvedMeeting,
): PlainMemberState {
  const elapsedS = clampScalar(Number(time - plan.start) / Number(SECOND), 0, plan.durationS);
  const seat0 = plan.seatsBeforeM[slotIndex] ?? ZERO_VEC3;
  const seat1 = plan.seatsNowM[slotIndex] ?? ZERO_VEC3;
  const own = habitsOf(plan, slotIndex), { lagS, boutPhaseS, leavesM: startPos, arrivesM: arrivePos, standFacing } = own;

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
      };
    }
  }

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
      };
    }
  }

  if (plan.stayActivity !== 'feed' || elapsedS < lagS + plan.travelDurationS) {
    const base = elapsedS < lagS ? startPos : arrivePos;
    if (own.standing?.baseM !== base) own.standing = { baseM: base, state: { positionM: [base[0], base[1], ground.face.heightM(base[0], base[1])], velocityMps: ZERO_VEC3, facingDir: standFacing } };
    return own.standing.state;
  }

  const boutCoord = (elapsedS - boutPhaseS) / FEED_BOUT_S;
  const boutIndex = Math.floor(boutCoord);
  const withinBoutS = (boutCoord - boutIndex) * FEED_BOUT_S;
  if (own.grazing?.bout === boutIndex && withinBoutS >= own.grazing.fromS) return own.grazing.state;
  const biteA = biteAt(plan, slotIndex, boutIndex - 1, ground);
  const biteB = biteAt(plan, slotIndex, boutIndex, ground);
  const stepVec = subVec3(biteB, biteA);
  const stepDist = hypot2(stepVec[0], stepVec[1]);
  const goneShare = stepDist > 1e-6 ? goneDistanceM(withinBoutS, stepDist, 0.72) / stepDist : 1;
  const stepSpeed = stepDist > 1e-6 ? goneSpeedMps(withinBoutS, stepDist, 0.72) : 0;
  const stepDir = stepDist > 1e-6 ? unitFlatVec3(stepVec) : (lengthVec3(plan.creepVelocityMps) > 0 ? unitFlatVec3(plan.creepVelocityMps) : standFacing);
  const xy = addVec3(addVec3(plan.toM, seat1), mixVec3(biteA, biteB, goneShare));

  const state = {
    positionM: [xy[0], xy[1], ground.face.heightM(xy[0], xy[1])],
    velocityMps: addVec3(plan.creepVelocityMps, stepDir, stepSpeed),
    facingDir: stepDir,
  } as const;
  // source: OURS, once the step to a bite is done the animal stands at it until the next
  if (goneShare === 1 && stepSpeed === 0) own.grazing = { bout: boutIndex, fromS: withinBoutS, state };
  return state;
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
      ...plan.waterStop && { waterStop: plan.waterStop },
      reason: plan.reason,
      fromM: plan.toM,
      toM: addVec3(plan.toM, plan.creepVelocityMps, Math.max(0, plan.durationS - plan.travelDurationS)),
    });
  }
  return pieces;
}
