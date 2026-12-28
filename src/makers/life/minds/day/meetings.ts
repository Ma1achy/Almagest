import { cos, exp, sin } from '../../../../core/math/det';
import { SECOND, type Moment } from '../../../../universe/time/clock';
import type { BeingId } from './lives';
import type { OpenGround } from '../open-ground';
import {
  PI_RAD,
  TAU_RAD,
  addVec3,
  atan2Det,
  clampScalar,
  easeQuintic,
  flatVec3,
  goneDistanceM,
  goneSpeedMps,
  lengthVec3,
  mixVec3,
  scaleVec3,
  smoothStep,
  subVec3,
  unitFlatVec3,
  ZERO_VEC3,
  type Vec3M,
} from '../math';
import { seatOnGroundM } from '../places';
import type { MindRecord } from '../record';
import { HUNT_TOTAL_STEPS, MEETING_SOLVER_HZ, solveHuntMeeting } from './hunt';

export type MeetingKind = 'hunt' | 'mating' | 'market' | 'quarrel';
export type MeetingOutcome = 'caught' | 'escaped' | 'paired' | 'parted' | 'traded' | 'yielded';

export interface MeetingParticipant {
  readonly speciesId: string;
  readonly groupIndex: number;
  readonly slotIndex: number;
  readonly groupSlots: number;
  readonly beingId: BeingId;
  readonly yawRad: number;
  readonly role: 'predator' | 'prey' | 'suitor' | 'mate' | 'seller' | 'buyer' | 'challenger' | 'rival';
}

export interface ScheduledMeeting {
  readonly id: string;
  readonly kind: MeetingKind;
  readonly seed: number;
  readonly start: Moment;
  readonly end: Moment;
  readonly placeM: Vec3M;
  readonly gatherAM: Vec3M;
  readonly gatherBM: Vec3M;
  readonly afterPlaceAM: Vec3M;
  readonly afterPlaceBM: Vec3M;
  readonly sideA: MeetingParticipant;
  readonly sideB: MeetingParticipant;
  readonly outcome: MeetingOutcome;
  readonly goods: readonly string[];
}

export interface KinematicState {
  readonly positionM: Vec3M;
  readonly velocityMps: Vec3M;
  readonly accelerationMps2: Vec3M;
}

export interface SolvedMeeting {
  readonly meeting: ScheduledMeeting;
  readonly decisionAt: Moment;
  readonly decisionPlaceM: Vec3M;
  readonly asPlanned: boolean;
  readonly stepsComputed: number;
  stateAt(side: 'A' | 'B', slotIndex: number, time: Moment): KinematicState;
}

export function meetingDurationSeconds(kind: MeetingKind): number {
  switch (kind) {
    case 'hunt':
      return HUNT_TOTAL_STEPS / MEETING_SOLVER_HZ;
    case 'mating':
      return 60;
    case 'quarrel':
      return 90;
    case 'market':
      return 600;
  }
}

function solveSocialMeeting(
  meeting: ScheduledMeeting,
  recordA: MindRecord,
  recordB: MindRecord,
  ground: OpenGround,
): SolvedMeeting {
  const durationS = meetingDurationSeconds(meeting.kind);
  const halfSteps = (BigInt(Math.round(durationS * 500)) * SECOND) / 1000n;
  const decisionAt = meeting.start + halfSteps;
  const centerZ = ground.face.heightM(meeting.placeM[0], meeting.placeM[1]);
  const decisionPlaceM: Vec3M = [meeting.placeM[0], meeting.placeM[1], centerZ];
  const toA = subVec3(meeting.gatherAM, meeting.placeM);
  const baseAngleRad = atan2Det(toA[1], toA[0]);
  const axisDir: Vec3M = [-cos(baseAngleRad), -sin(baseAngleRad), 0];

  return {
    meeting,
    decisionAt,
    decisionPlaceM,
    asPlanned: true,
    stepsComputed: 1,
    stateAt(side: 'A' | 'B', slotIndex: number, time: Moment): KinematicState {
      const elapsedS = clampScalar(Number(time - meeting.start) / Number(SECOND), 0, durationS);
      const record = side === 'A' ? recordA : recordB;
      const sign = side === 'A' ? -1 : 1;
      const leadSlot = side === 'A' ? meeting.sideA.slotIndex : meeting.sideB.slotIndex;
      const isLead = slotIndex === leadSlot;
      const gather = side === 'A' ? meeting.gatherAM : meeting.gatherBM;
      const yawRad = side === 'A' ? meeting.sideA.yawRad : meeting.sideB.yawRad;

      const evalPosition = (tS: number): Vec3M => {
        const enterShare = easeQuintic(tS / (durationS * 0.25));
        const leaveShare = easeQuintic((tS - durationS * 0.75) / (durationS * 0.25));
        const seat = seatOnGroundM(slotIndex, record.body.spacingM, yawRad);
        const campPos = addVec3(gather, seat);

        let middlePos = campPos;
        if (meeting.kind === 'mating' && isLead) {
          const orbitAngle = baseAngleRad + (side === 'B' ? PI_RAD : 0) + TAU_RAD * ((tS / durationS) * 1.5);
          const pairRadius = 0.75 * record.body.spacingM * (1 - 0.35 * sin(PI_RAD * clampScalar((tS - durationS * 0.2) / (durationS * 0.6), 0, 1)));
          middlePos = addVec3(meeting.placeM, [cos(orbitAngle), sin(orbitAngle), 0], pairRadius);
        } else if (meeting.kind === 'market') {
          const stallRadius = isLead ? 0.55 * record.body.spacingM : 1.8 * record.body.spacingM;
          const arcAngle = baseAngleRad + (side === 'B' ? PI_RAD : 0) + (slotIndex - 1.5) * 0.28;
          middlePos = addVec3(meeting.placeM, [cos(arcAngle), sin(arcAngle), 0], stallRadius);
        } else if (meeting.kind === 'quarrel') {
          const surge = sin(TAU_RAD * (tS / 22)) * smoothStep(0, 15, tS) * (1 - smoothStep(durationS * 0.55, durationS * 0.8, tS));
          const standOff = (isLead ? 0.9 : 2.2) * record.body.spacingM - 0.45 * record.body.spacingM * surge;
          const yieldRetreat = side === 'B' && meeting.outcome === 'yielded'
            ? 3.5 * record.body.spacingM * easeQuintic((tS - durationS * 0.5) / (durationS * 0.35))
            : 0;
          middlePos = addVec3(addVec3(meeting.placeM, axisDir, sign * (standOff + yieldRetreat)), seat, isLead ? 0.15 : 0.6);
        }

        const entered = mixVec3(campPos, middlePos, enterShare);
        const xy = mixVec3(entered, campPos, leaveShare);
        return [xy[0], xy[1], ground.face.heightM(xy[0], xy[1])];
      };

      const dt = 0.02;
      const pos = evalPosition(elapsedS);
      const posBefore = evalPosition(Math.max(0, elapsedS - dt));
      const posAfter = evalPosition(Math.min(durationS, elapsedS + dt));
      const span = Math.max(1e-6, Math.min(durationS, elapsedS + dt) - Math.max(0, elapsedS - dt));
      return {
        positionM: pos,
        velocityMps: scaleVec3(subVec3(posAfter, posBefore), 1 / span),
        accelerationMps2: ZERO_VEC3,
      };
    },
  };
}

const SETTLE_S = 1.5;
const ARRIVE_EARLY_S = 30;

export function walkFromMeeting(from: KinematicState, goalM: Vec3M, sinceS: number, leftS: number, cruiseMps: number): { positionM: Vec3M; velocityMps: Vec3M } {
  const slowing = exp(-sinceS / SETTLE_S), coast = scaleVec3(flatVec3(from.velocityMps), SETTLE_S);
  const way = flatVec3(subVec3(goalM, addVec3(from.positionM, coast))), lengthM = lengthVec3(way);
  const speed = Math.max(cruiseMps, lengthM / Math.max(1, leftS - ARRIVE_EARLY_S)), dir = unitFlatVec3(way);
  return {
    positionM: addVec3(addVec3(from.positionM, coast, 1 - slowing), dir, goneDistanceM(sinceS, lengthM, speed)),
    velocityMps: addVec3(scaleVec3(flatVec3(from.velocityMps), slowing), dir, goneSpeedMps(sinceS, lengthM, speed)),
  };
}

export function solveMeeting(meeting: ScheduledMeeting, recordA: MindRecord, recordB: MindRecord, ground: OpenGround): SolvedMeeting {
  return (meeting.kind === 'hunt' ? solveHuntMeeting : solveSocialMeeting)(meeting, recordA, recordB, ground);
}
