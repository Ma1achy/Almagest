import { SECOND, type Moment } from '../../../../universe/time/clock';
import { streamOf } from '../../../../core/stream/index';
import type { OpenGround } from '../open-ground';
import {
  addVec3,
  clampScalar,
  dotVec3,
  flatVec3,
  hermiteVec3,
  hermiteVelocityVec3,
  hypot2,
  lengthVec3,
  mixScalar,
  mixVec3,
  perpendicularOff,
  scaleVec3,
  smoothStep,
  subVec3,
  tanhDet,
  turnFlatVec3,
  unitFlatVec3,
  wanderWave,
  ZERO_VEC3,
  type Vec3M,
} from '../math';
import { seatOnGroundM } from '../places';
import type { MindBodyPart, MindRecord } from '../record';
import type {
  KinematicState,
  ScheduledMeeting,
  SolvedMeeting,
} from './meetings';

// source: 30 Hz encounter solver grid, 4 s stalk run-up + 40 s chase/regroup = 44 s total (OLD-exact-minds chase.rs)
export const MEETING_SOLVER_HZ = 30;
export const HUNT_TOTAL_STEPS = 1320;
const STEP_S = 1 / MEETING_SOLVER_HZ;
const HUNT_CALM_STEPS = 120;
const MAX_HUNT_REHEARSALS = 48;

function pickChance(seed: number, index: number, salt: number): number {
  return (streamOf(streamOf(seed >>> 0, 0x6d656574 ^ salt, index), 0x7069636b, salt) >>> 0) / 4294967296;
}

// source: longitudinal traction & lateral centripetal grip envelope min(grip, 5 * speed) with stamina fade (OLD-exact-minds chase.rs Body::gives)
function bodyAccelerationMps2(body: MindBodyPart, velocityMps: Vec3M, desiredAccMps2: Vec3M, freshShare: number): Vec3M {
  const speed = lengthVec3(velocityMps);
  if (speed < 0.3) {
    const scale = body.pushMps2 / Math.sqrt(body.pushMps2 * body.pushMps2 + dotVec3(desiredAccMps2, desiredAccMps2));
    return scaleVec3(desiredAccMps2, scale);
  }
  const forward = scaleVec3(velocityMps, 1 / speed);
  const alongReq = dotVec3(desiredAccMps2, forward);
  const sideVec = flatVec3(subVec3(desiredAccMps2, scaleVec3(forward, alongReq)));
  const topSpeed = body.topSpeedMps * mixScalar(0.62, 1.0, freshShare);
  let alongGiven = alongReq > 0
    ? (() => {
        const cap = Math.max(0, body.pushMps2 * (1 - speed / Math.max(0.5, topSpeed))) * mixScalar(0.6, 1.0, freshShare) + 1e-6;
        return cap * tanhDet(alongReq / cap);
      })()
    : body.brakeMps2 * tanhDet(alongReq / Math.max(0.5, body.brakeMps2));
  if (speed > topSpeed) {
    alongGiven -= 3.0 * (speed - topSpeed);
  }
  const sideLen = lengthVec3(sideVec);
  const gripCap = Math.min(body.gripMps2, 5.0 * speed) + 1e-6;
  const sideFactor = gripCap * tanhDet(sideLen / gripCap) / Math.max(1e-9, sideLen);
  return addVec3(scaleVec3(forward, alongGiven), sideVec, sideFactor);
}

interface HuntRehearsalResult {
  readonly preyCount: number;
  readonly predatorCount: number;
  readonly states: KinematicState[];
  readonly catchStep: number | null;
  readonly catchPlaceM: Vec3M | null;
  readonly overStep: number;
  readonly burstStep: number;
  readonly take: number;
}

function playHuntRehearsal(
  meeting: ScheduledMeeting,
  predatorRecord: MindRecord,
  preyRecord: MindRecord,
  ground: OpenGround,
  take: number,
  stopEarly: boolean,
): HuntRehearsalResult {
  const preyCount = Math.max(1, meeting.sideB.groupSlots);
  const predatorCount = Math.max(1, meeting.sideA.groupSlots);
  const totalActors = preyCount + predatorCount;
  const targetSlot = Math.min(preyCount - 1, Math.max(0, meeting.sideB.slotIndex));
  const leadPredatorIdx = preyCount + Math.min(predatorCount - 1, Math.max(0, meeting.sideA.slotIndex));

  const denM = meeting.gatherAM, waitS = 1.6 + 2.8 * pickChance(meeting.seed, take, 3);
  const burstStep = HUNT_CALM_STEPS + Math.trunc(waitS * MEETING_SOLVER_HZ);
  const wantCatch = meeting.outcome === 'caught';
  // source: OLD-exact-minds chase.rs, the slower of a herd are caught; the fall with each rehearsal is OURS
  const weakness = wantCatch ? Math.max(0.5, 0.92 - 0.009 * take) : 1.04;
  const catchRadiusM = Math.max(1.25, 0.68 * (predatorRecord.body.shoulderM + preyRecord.body.shoulderM));

  const preyYaw = meeting.sideB.yawRad, predYaw = meeting.sideA.yawRad;

  let current: KinematicState[] = [];
  for (let i = 0; i < preyCount; i++) {
    const p = addVec3(meeting.placeM, seatOnGroundM(i, preyRecord.body.spacingM, preyYaw));
    current.push({ positionM: [p[0], p[1], ground.face.heightM(p[0], p[1])], velocityMps: ZERO_VEC3, accelerationMps2: ZERO_VEC3 });
  }
  for (let j = 0; j < predatorCount; j++) {
    const p = addVec3(denM, seatOnGroundM(j, predatorRecord.body.spacingM, predYaw));
    current.push({ positionM: [p[0], p[1], ground.face.heightM(p[0], p[1])], velocityMps: ZERO_VEC3, accelerationMps2: ZERO_VEC3 });
  }

  const history: KinematicState[] = [];
  const frightSteps = new Int32Array(preyCount);
  frightSteps.fill(0x7fffffff);

  let catchStep: number | null = null;
  let catchPlaceM: Vec3M | null = null;
  let overStep = HUNT_TOTAL_STEPS;
  let stopAtStep = HUNT_TOTAL_STEPS;

  for (let step = 0; step <= HUNT_TOTAL_STEPS; step++) {
    for (let a = 0; a < totalActors; a++) {
      history.push(current[a]!);
    }
    if (step === stopAtStep) break;

    const leadPred = current[leadPredatorIdx]!;
    const targetPrey = current[targetSlot]!;
    const sinceBurstS = (step - burstStep) * STEP_S;

    if (step === burstStep) {
      for (let i = 0; i < preyCount; i++) {
        const dist = hypot2(current[i]!.positionM[0] - leadPred.positionM[0], current[i]!.positionM[1] - leadPred.positionM[1]);
        const delayS = 0.10 + dist / 70 + 0.25 * pickChance(meeting.seed ^ 0xc4a5e, take * 64 + i, 1);
        frightSteps[i] = burstStep + Math.trunc(delayS * MEETING_SOLVER_HZ);
      }
    }

    const toTarget = subVec3(targetPrey.positionM, leadPred.positionM);
    const flatDist = hypot2(toTarget[0], toTarget[1]);
    if (overStep === HUNT_TOTAL_STEPS && sinceBurstS > 0) {
      if (flatDist <= catchRadiusM) {
        catchStep = step;
        catchPlaceM = targetPrey.positionM;
        overStep = step;
      } else if ((sinceBurstS > 10 && flatDist > 9.5) || sinceBurstS > 17.5) {
        overStep = step;
      }
      if (overStep === step && stopEarly) {
        stopAtStep = step + 1;
      }
    }

    const isDone = step >= overStep;
    const calmBlend = isDone ? smoothStep(30, 170, step - overStep) : 0;
    const next: KinematicState[] = new Array(totalActors);

    for (let i = 0; i < preyCount; i++) {
      const me = current[i]!;
      const isTarget = i === targetSlot;
      const isCaught = isTarget && catchStep !== null;
      let desiredAcc: Vec3M;

      if (isCaught) {
        desiredAcc = scaleVec3(me.velocityMps, -4.5);
      } else if (step < frightSteps[i]!) {
        desiredAcc = ZERO_VEC3;
      } else {
        const awayFromPred = flatVec3(subVec3(me.positionM, leadPred.positionM));
        const distFromPred = Math.max(1e-6, hypot2(awayFromPred[0], awayFromPred[1]));
        let fleeDir = scaleVec3(awayFromPred, 1 / distFromPred);
        const ranS = (step - frightSteps[i]!) * STEP_S;

        let repel = ZERO_VEC3;
        for (let k = 0; k < preyCount; k++) {
          if (k === i) continue;
          const diff = flatVec3(subVec3(me.positionM, current[k]!.positionM));
          const d2 = dotVec3(diff, diff);
          const minGap = 1.2 * preyRecord.body.spacingM;
          if (d2 < minGap * minGap && d2 > 1e-9) {
            const d = Math.sqrt(d2);
            repel = addVec3(repel, diff, (1 - d / minGap) * 7.0 / d);
          }
        }

        if (isTarget) {
          const dodgeSlot = Math.floor(sinceBurstS * 0.75 + pickChance(meeting.seed, take * 64 + 63, 5));
          const dodgeSide = pickChance(meeting.seed ^ 0xd0d6e, take * 128 + dodgeSlot, 1) < 0.5 ? -1 : 1;
          const hot = smoothStep(8.0, 3.0, distFromPred);
          const curDir = lengthVec3(me.velocityMps) > 0.2 ? unitFlatVec3(me.velocityMps) : fleeDir;
          const weave = 0.42 * wanderWave(sinceBurstS * 0.55, (meeting.seed ^ (take << 8) ^ 0x3ea) >>> 0) * (1 - hot);
          fleeDir = turnFlatVec3(unitFlatVec3(mixVec3(curDir, fleeDir, mixScalar(0.75, 0.35, hot))), dodgeSide * 1.25 * hot + weave);
        } else {
          const predDir = unitFlatVec3(leadPred.velocityMps);
          const passed = smoothStep(-2, 10, -dotVec3(awayFromPred, predDir));
          const sideOut = unitFlatVec3(perpendicularOff(awayFromPred, predDir));
          fleeDir = unitFlatVec3(addVec3(addVec3(fleeDir, unitFlatVec3(me.velocityMps), 0.7), sideOut, 0.5 + 0.4 * passed));
          fleeDir = turnFlatVec3(fleeDir, 0.45 * wanderWave(sinceBurstS * 0.7, (meeting.seed ^ (i * 131 + 7)) >>> 0));
        }

        const pace = isTarget
          ? preyRecord.body.topSpeedMps * weakness
          : preyRecord.body.topSpeedMps * (0.82 + 0.12 * pickChance(meeting.seed, i, 2)) * mixScalar(1.0, 0.7, smoothStep(25, 70, distFromPred));
        desiredAcc = addVec3(scaleVec3(subVec3(scaleVec3(fleeDir, pace), me.velocityMps), 2.2), repel);
        const bodyUsed: MindBodyPart = isTarget
          ? { ...preyRecord.body, topSpeedMps: preyRecord.body.topSpeedMps * weakness }
          : preyRecord.body;
        const fresh = 1 - 0.5 * smoothStep(preyRecord.body.enduranceS * 0.6, preyRecord.body.enduranceS, ranS);
        desiredAcc = bodyAccelerationMps2(bodyUsed, me.velocityMps, desiredAcc, fresh);

        if (calmBlend > 0) {
          const regroupSeat = addVec3(meeting.afterPlaceBM, seatOnGroundM(i, preyRecord.body.spacingM, preyYaw));
          const need = flatVec3(subVec3(regroupSeat, me.positionM));
          const needLen = hypot2(need[0], need[1]);
          const leftS = Math.max(1.0, (HUNT_TOTAL_STEPS - 120 - step) * STEP_S);
          const wantSpeed = Math.min(9.0, Math.max(1.1, (1.25 * needLen) / leftS));
          const wantVel = needLen > 1e-4 ? scaleVec3(need, Math.min(needLen * 0.7, wantSpeed) / needLen) : ZERO_VEC3;
          const homeAcc = addVec3(scaleVec3(subVec3(wantVel, me.velocityMps), 1.8), repel);
          desiredAcc = mixVec3(desiredAcc, homeAcc, calmBlend);
        }
      }

      const flatAcc: Vec3M = [desiredAcc[0], desiredAcc[1], 0];
      const lag = 0.10;
      const smoothAcc = addVec3(me.accelerationMps2, subVec3(flatAcc, me.accelerationMps2), STEP_S / (lag + STEP_S));
      const newVel = flatVec3(addVec3(me.velocityMps, smoothAcc, STEP_S));
      const nx = me.positionM[0] + 0.5 * (me.velocityMps[0] + newVel[0]) * STEP_S;
      const ny = me.positionM[1] + 0.5 * (me.velocityMps[1] + newVel[1]) * STEP_S;
      next[i] = {
        positionM: [nx, ny, ground.face.heightM(nx, ny)],
        velocityMps: newVel,
        accelerationMps2: smoothAcc,
      };
    }

    const updatedTarget = current[targetSlot]!;
    for (let j = 0; j < predatorCount; j++) {
      const idx = preyCount + j;
      const pred = current[idx]!;
      const isLead = idx === leadPredatorIdx;
      const companionOffset = isLead ? ZERO_VEC3 : seatOnGroundM(j, predatorRecord.body.spacingM, predYaw);
      const aimPoint = addVec3(updatedTarget.positionM, companionOffset, isLead ? 0 : 0.65);
      const diff = flatVec3(subVec3(aimPoint, pred.positionM));
      const dist = hypot2(diff[0], diff[1]);

      let desiredAcc: Vec3M;
      if (step < burstStep) {
        const creepSpeed = mixScalar(0.55, 1.05, smoothStep(18, 45, dist)) * (dist < 14 ? 0.2 : 1.0);
        const dir = dist > 1e-6 ? scaleVec3(diff, 1 / dist) : [1, 0, 0] as Vec3M;
        desiredAcc = scaleVec3(subVec3(scaleVec3(dir, creepSpeed * smoothStep(0, 60, step)), pred.velocityMps), 1.5);
      } else if (!isDone) {
        const leadAheadS = Math.min(0.9, dist / 12);
        const aimDir = unitFlatVec3(addVec3(diff, updatedTarget.velocityMps, leadAheadS));
        const fresh = 1 - smoothStep(predatorRecord.body.enduranceS, predatorRecord.body.enduranceS + 7.5, sinceBurstS);
        const lunge = 1 + 0.10 * smoothStep(5.0, 2.0, dist);
        const rawAcc = scaleVec3(subVec3(scaleVec3(aimDir, predatorRecord.body.topSpeedMps * lunge), pred.velocityMps), 3.0);
        desiredAcc = bodyAccelerationMps2(
          { ...predatorRecord.body, topSpeedMps: predatorRecord.body.topSpeedMps * lunge },
          pred.velocityMps,
          rawAcc,
          fresh,
        );
      } else if (catchStep !== null) {
        const standPlace = addVec3(catchPlaceM!, companionOffset, isLead ? 0 : 0.5);
        const toKill = flatVec3(subVec3(standPlace, pred.positionM));
        const dKill = hypot2(toKill[0], toKill[1]);
        const holdVel = dKill > 0.4 ? scaleVec3(toKill, clampScalar(2 * (dKill - 0.4), 0, 5) / dKill) : ZERO_VEC3;
        desiredAcc = scaleVec3(subVec3(addVec3(holdVel, updatedTarget.velocityMps, 0.8), pred.velocityMps), 5.0);
      } else {
        const walkShare = smoothStep(4.0, 9.0, (step - overStep) * STEP_S);
        const retreatTarget = addVec3(meeting.afterPlaceAM, companionOffset);
        const backDir = unitFlatVec3(subVec3(retreatTarget, pred.positionM));
        desiredAcc = scaleVec3(
          subVec3(scaleVec3(backDir, predatorRecord.body.cruiseSpeedMps * walkShare), pred.velocityMps),
          mixScalar(0.9, 1.4, walkShare),
        );
      }

      const flatAcc: Vec3M = [desiredAcc[0], desiredAcc[1], 0];
      const smoothAcc = addVec3(pred.accelerationMps2, subVec3(flatAcc, pred.accelerationMps2), STEP_S / (0.08 + STEP_S));
      const newVel = flatVec3(addVec3(pred.velocityMps, smoothAcc, STEP_S));
      const nx = pred.positionM[0] + 0.5 * (pred.velocityMps[0] + newVel[0]) * STEP_S;
      const ny = pred.positionM[1] + 0.5 * (pred.velocityMps[1] + newVel[1]) * STEP_S;
      next[idx] = {
        positionM: [nx, ny, ground.face.heightM(nx, ny)],
        velocityMps: newVel,
        accelerationMps2: smoothAcc,
      };
    }

    current = next;
  }

  return {
    preyCount,
    predatorCount,
    states: history,
    catchStep,
    catchPlaceM,
    overStep: Math.min(overStep, Math.trunc(history.length / totalActors) - 1),
    burstStep,
    take,
  };
}

export function solveHuntMeeting(
  meeting: ScheduledMeeting,
  predatorRecord: MindRecord,
  preyRecord: MindRecord,
  ground: OpenGround,
): SolvedMeeting {
  const wantCatch = meeting.outcome === 'caught';
  let chosenTake = 0;
  let asPlanned = false;
  let stepsComputed = 0;
  for (let take = 0; take < MAX_HUNT_REHEARSALS && !asPlanned; take++) {
    const trial = playHuntRehearsal(meeting, predatorRecord, preyRecord, ground, take, true);
    stepsComputed += trial.overStep * (trial.preyCount + trial.predatorCount);
    asPlanned = (trial.catchStep !== null) === wantCatch;
    chosenTake = take;
  }

  const full = playHuntRehearsal(meeting, predatorRecord, preyRecord, ground, chosenTake, false);
  const totalActors = full.preyCount + full.predatorCount;
  stepsComputed += HUNT_TOTAL_STEPS * totalActors;
  const targetSlot = Math.min(full.preyCount - 1, Math.max(0, meeting.sideB.slotIndex));
  const { states } = full;
  const decisionStep = full.catchStep ?? full.overStep;

  const decisionPlaceM = states[decisionStep * totalActors + targetSlot]!.positionM;
  const decisionOffsetSteps = (BigInt(decisionStep) * SECOND) / BigInt(MEETING_SOLVER_HZ);
  const decisionAt = meeting.start + decisionOffsetSteps;

  return {
    meeting,
    decisionAt,
    decisionPlaceM,
    asPlanned,
    stepsComputed,
    stateAt(side: 'A' | 'B', slotIndex: number, time: Moment): KinematicState {
      const actorIndex = side === 'A'
        ? full.preyCount + Math.min(full.predatorCount - 1, Math.max(0, slotIndex))
        : Math.min(full.preyCount - 1, Math.max(0, slotIndex));
      const elapsedTicks = time - meeting.start;
      const scaled = elapsedTicks * BigInt(MEETING_SOLVER_HZ);
      const rawStep = Number(scaled / SECOND);
      const maxStep = Math.trunc(states.length / totalActors) - 1;
      if (rawStep <= 0) return states[actorIndex]!;
      if (rawStep >= maxStep) return states[maxStep * totalActors + actorIndex]!;
      const remTicks = Number(scaled - BigInt(rawStep) * SECOND);
      const share = remTicks / Number(SECOND);
      const s0 = states[rawStep * totalActors + actorIndex]!;
      const s1 = states[(rawStep + 1) * totalActors + actorIndex]!;
      const interpPos = hermiteVec3(s0.positionM, s0.velocityMps, s1.positionM, s1.velocityMps, STEP_S, share);
      return {
        positionM: [interpPos[0], interpPos[1], ground.face.heightM(interpPos[0], interpPos[1])],
        velocityMps: hermiteVelocityVec3(s0.positionM, s0.velocityMps, s1.positionM, s1.velocityMps, STEP_S, share),
        accelerationMps2: mixVec3(s0.accelerationMps2, s1.accelerationMps2, share),
      };
    },
  };
}
