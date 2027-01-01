import {
  PI,
  clamp,
  datan2,
  qArc,
  qAxisAngle,
  qConj,
  qEulerZyx,
  qMul,
  qToEulerZyx,
  qTurn,
  qUnit,
  smoothStep,
  vAdd,
  vCross,
  vDot,
  vLen,
  vScale,
  vSub,
  vUnit,
  wrapRad,
  type Quat,
  type Vec3,
} from '../../../../makers/shared/motion/det';
import { hingedLimb, hingeReach } from '../../../../makers/shared/motion/law.twin';
import type { CompiledBody, JointLimitsRad, JointRecord } from '../../../../makers/shared/motion/record';

const FIXED_CHAIN_IK_STEPS = 12;
const SHORT_ENOUGH_M = 5e-5;

export interface IkChainSolution {
  localRotations: [number, number, number, number][];
  worldPositionsM: [number, number, number][];
  worldRotations: [number, number, number, number][];
  shortfallM: number;
  iterations: number;
}

function rawLimitMargin(rx: number, ry: number, rz: number, limits: JointLimitsRad): number {
  const vals = [rx, ry, rz];
  let worst = Infinity;
  for (let a = 0; a < 3; a++) {
    if (limits.spinAxis && Math.abs(limits.spinAxis[a]!) > 0.5) continue;
    worst = Math.min(worst, vals[a]! - limits.min[a]!, limits.max[a]! - vals[a]!);
  }
  return worst;
}

function eulerZyxForLimits(localQuat: Quat, limits: JointLimitsRad): [rollX: number, pitchY: number, yawZ: number] {
  const [rxA, ryA, rzA] = qToEulerZyx(localQuat);
  const rxB = wrapRad(rxA + PI);
  const ryB = ryA >= 0 ? PI - ryA : -PI - ryA;
  const rzB = wrapRad(rzA + PI);
  return rawLimitMargin(rxB, ryB, rzB, limits) > rawLimitMargin(rxA, ryA, rzA, limits)
    ? [rxB, ryB, rzB]
    : [rxA, ryA, rzA];
}

export function clampRotationToLimits(localQuat: Quat, limits: JointLimitsRad): [number, number, number, number] {
  const [rx, ry, rz] = eulerZyxForLimits(localQuat, limits);
  const cx = limits.spinAxis && Math.abs(limits.spinAxis[0]) > 0.5 ? rx : clamp(rx, limits.min[0], limits.max[0]);
  const cy = limits.spinAxis && Math.abs(limits.spinAxis[1]) > 0.5 ? ry : clamp(ry, limits.min[1], limits.max[1]);
  const cz = limits.spinAxis && Math.abs(limits.spinAxis[2]) > 0.5 ? rz : clamp(rz, limits.min[2], limits.max[2]);
  return qEulerZyx(cz, cy, cx);
}

export function jointLimitMarginRad(localQuat: Quat, limits: JointLimitsRad): number {
  const [rx, ry, rz] = eulerZyxForLimits(localQuat, limits);
  return rawLimitMargin(rx, ry, rz, limits);
}

function forwardChain(
  body: CompiledBody,
  jointIndices: readonly number[],
  rootWorldPosM: Vec3,
  parentWorldRot: Quat,
  localRots: readonly [number, number, number, number][],
): { positions: [number, number, number][]; worldRots: [number, number, number, number][] } {
  const positions: [number, number, number][] = [[rootWorldPosM[0], rootWorldPosM[1], rootWorldPosM[2]]];
  const worldRots: [number, number, number, number][] = [];
  let curRot: [number, number, number, number] = [parentWorldRot[0], parentWorldRot[1], parentWorldRot[2], parentWorldRot[3]];

  for (let k = 0; k < jointIndices.length; k++) {
    const local = localRots[k] ?? [0, 0, 0, 1];
    curRot = qUnit(qMul(curRot, local));
    worldRots.push(curRot);
    if (k + 1 < jointIndices.length) {
      const nextJoint = body.joints[jointIndices[k + 1]!]!;
      const restVec = nextJoint.record.restOffsetM;
      positions.push(vAdd(positions[k]!, qTurn(restVec, curRot)));
    }
  }
  return { positions, worldRots };
}

function isSingleAxisHinge(limits: JointLimitsRad): boolean {
  const spans = [
    limits.max[0] - limits.min[0],
    limits.max[1] - limits.min[1],
    limits.max[2] - limits.min[2],
  ].sort((a, b) => a - b);
  return spans[1]! < 0.45 && spans[2]! > 0.6;
}

function primaryHingeAxis(limits: JointLimitsRad): [number, number, number] {
  const spans = [
    limits.max[0] - limits.min[0],
    limits.max[1] - limits.min[1],
    limits.max[2] - limits.min[2],
  ];
  if (spans[0]! > spans[1]! && spans[0]! > spans[2]!) return [1, 0, 0];
  if (spans[2]! > spans[1]! && spans[2]! > spans[0]!) return [0, 0, 1];
  return [0, 1, 0];
}

interface Hinge { axis: Vec3; loRad: number; hiRad: number }

function hingeOf(upperM: Vec3, limits: JointLimitsRad, poleDir: Vec3): Hinge {
  if (isSingleAxisHinge(limits)) {
    const axis = primaryHingeAxis(limits);
    return { axis, loRad: vDot(limits.min, axis), hiRad: vDot(limits.max, axis) };
  }
  const widest = Math.max(...limits.max, ...limits.min.map(lo => -lo));
  const sideways = vCross(poleDir, upperM);
  return { axis: vUnit(vLen(sideways) > 1e-6 ? sideways : vCross([0, 1, 0], upperM), [1, 0, 0]), loRad: 0, hiRad: Math.min(widest, 3.05) };
}

export function longestReachM(body: CompiledBody, upper: number, lower: number, poleDir: Vec3): number {
  const r0 = body.joints[upper]!.record.restOffsetM, limits = body.joints[upper]!.record.limitsRad;
  const { axis, loRad, hiRad } = hingeOf(r0, limits, poleDir);
  return hingeReach(r0, body.joints[lower]!.record.restOffsetM, axis, loRad, hiRad)[1]!;
}

export function solveTwoBoneIk(
  body: CompiledBody,
  jointIndices: readonly [number, number, number],
  rootWorldPosM: Vec3,
  parentWorldRot: Quat,
  targetWorldPosM: Vec3,
  poleWorldDir: Vec3,
): IkChainSolution {
  const [j0, j1, j2] = jointIndices.map(i => body.joints[i]!.record) as [JointRecord, JointRecord, JointRecord];
  const toParent = qConj(parentWorldRot);
  const { axis, loRad, hiRad } = hingeOf(j1.restOffsetM, j1.limitsRad, qTurn(poleWorldDir, toParent));
  const limb = hingedLimb(j1.restOffsetM, j2.restOffsetM, axis, loRad, hiRad, qTurn(vSub(targetWorldPosM, rootWorldPosM), toParent));
  const localRotations: [number, number, number, number][] = [
    clampRotationToLimits(qUnit([limb[1]!, limb[2]!, limb[3]!, limb[4]!]), j0.limitsRad),
    clampRotationToLimits(qAxisAngle(axis, limb[0]!), j1.limitsRad),
    clampRotationToLimits([0, 0, 0, 1], j2.limitsRad),
  ];
  const { positions, worldRots } = forwardChain(body, jointIndices, rootWorldPosM, parentWorldRot, localRotations);
  return {
    localRotations,
    worldPositionsM: positions,
    worldRotations: worldRots,
    shortfallM: vLen(vSub(targetWorldPosM, positions[2]!)),
    iterations: 1,
  };
}

export function solveChainIk(
  body: CompiledBody,
  jointIndices: readonly number[],
  rootWorldPosM: Vec3,
  parentWorldRot: Quat,
  targetWorldPosM: Vec3,
  poleWorldDir: Vec3,
  restBiasRad = 0,
): IkChainSolution {
  const nLinks = jointIndices.length - 1;
  let localRotations: [number, number, number, number][] = jointIndices.map((jIdx, k) => {
    if (k === nLinks) return clampRotationToLimits([0, 0, 0, 1], body.joints[jIdx]!.record.limitsRad);
    const lim = body.joints[jIdx]!.record.limitsRad;
    const midPitch = 0.2 * (lim.min[1] + lim.max[1]) + restBiasRad * 0.25;
    return clampRotationToLimits(qEulerZyx(0, midPitch, 0), lim);
  });

  let bestSolution: IkChainSolution | null = null;

  if (nLinks === 2) {
    const [upper, lower, end] = jointIndices as readonly [number, number, number];
    bestSolution = solveTwoBoneIk(body, [upper, lower, end], rootWorldPosM, parentWorldRot, targetWorldPosM, poleWorldDir);
    if (bestSolution.shortfallM < SHORT_ENOUGH_M) return bestSolution;
    localRotations = bestSolution.localRotations.map(q => [...q]);
  } else if (nLinks === 3) {
    const j0 = body.joints[jointIndices[0]!]!;
    const j1 = body.joints[jointIndices[1]!]!;
    const j2 = body.joints[jointIndices[2]!]!;
    const j3 = body.joints[jointIndices[3]!]!;
    const lim0 = j0.record.limitsRad;
    const isBallRoot = (lim0.max[0] - lim0.min[0]) > 0.5 && (lim0.max[1] - lim0.min[1]) > 0.5;
    const isYawTurret = (lim0.max[2] - lim0.min[2]) > 1.5 && (lim0.max[0] - lim0.min[0]) < 0.25 && (lim0.max[1] - lim0.min[1]) < 0.25;

    if (isYawTurret) {
      const targetInParent = qTurn(vSub(targetWorldPosM, rootWorldPosM), qConj(parentWorldRot));
      const turretYaw = datan2(targetInParent[1], targetInParent[0]);
      const rot0 = clampRotationToLimits(qEulerZyx(turretYaw, 0, 0), lim0);
      const turretWorldRot = qUnit(qMul(parentWorldRot, rot0));
      const boomWorldPos = vAdd(rootWorldPosM, qTurn(j1.record.restOffsetM, turretWorldRot));
      const two = solveTwoBoneIk(
        body,
        [jointIndices[1]!, jointIndices[2]!, jointIndices[3]!],
        boomWorldPos,
        turretWorldRot,
        targetWorldPosM,
        poleWorldDir,
      );
      const turretLocalRots: [number, number, number, number][] = [rot0, two.localRotations[0]!, two.localRotations[1]!, two.localRotations[2]!];
      const fkTurret = forwardChain(body, jointIndices, rootWorldPosM, parentWorldRot, turretLocalRots);
      const shortfall = vLen(vSub(targetWorldPosM, fkTurret.positions[3]!));
      localRotations = turretLocalRots;
      bestSolution = {
        localRotations: turretLocalRots.map(q => [q[0], q[1], q[2], q[3]] as [number, number, number, number]),
        worldPositionsM: fkTurret.positions,
        worldRotations: fkTurret.worldRots,
        shortfallM: shortfall,
        iterations: 2,
      };
      if (shortfall < SHORT_ENOUGH_M) {
        return bestSolution;
      }
    } else if (isBallRoot) {
      const r2 = j3.record.restOffsetM;
      const l3 = Math.max(1e-5, vLen(r2));
      const maxTwoM = longestReachM(body, jointIndices[1]!, jointIndices[2]!, qTurn(poleWorldDir, qConj(parentWorldRot)));

      const chord = vSub(targetWorldPosM, rootWorldPosM);
      const chordLen = vLen(chord);
      const chordDir = vUnit(chord, [0, 0, -1]);
      const polePerp = vSub(poleWorldDir, vScale(chordDir, vDot(poleWorldDir, chordDir)));
      const poleUnit = vLen(polePerp) > 1e-6 ? vUnit(polePerp) : ([1, 0, 0] as Vec3);
      const slackShare = 1 - smoothStep(0.68 * (maxTwoM + l3), 0.94 * (maxTwoM + l3), chordLen);
      const hockTilt = (0.14 + 0.18 * restBiasRad) * slackShare;
      let footDirWorld = vUnit(vAdd(chordDir, vScale(poleUnit, hockTilt)), chordDir);
      let ankleTargetM = vSub(targetWorldPosM, vScale(footDirWorld, l3));
      if (vLen(vSub(ankleTargetM, rootWorldPosM)) > 0.996 * maxTwoM) {
        footDirWorld = chordDir;
        ankleTargetM = vSub(targetWorldPosM, vScale(footDirWorld, l3));
      }

      const two = solveTwoBoneIk(
        body,
        [jointIndices[0]!, jointIndices[1]!, jointIndices[2]!],
        rootWorldPosM,
        parentWorldRot,
        ankleTargetM,
        poleWorldDir,
      );
      const actualAnkleM = two.worldPositionsM[2]!;
      const kneeWorldRot = two.worldRotations[1]!;
      const wantFootLocal = qTurn(vSub(targetWorldPosM, actualAnkleM), qConj(kneeWorldRot));
      const rot2 = clampRotationToLimits(qArc(r2, wantFootLocal), j2.record.limitsRad);
      const rot3 = clampRotationToLimits([0, 0, 0, 1], j3.record.limitsRad);
      localRotations = [two.localRotations[0]!, two.localRotations[1]!, rot2, rot3];
      const fk3 = forwardChain(body, jointIndices, rootWorldPosM, parentWorldRot, localRotations);
      const shortfall = vLen(vSub(targetWorldPosM, fk3.positions[3]!));
      bestSolution = {
        localRotations: localRotations.map(q => [q[0], q[1], q[2], q[3]] as [number, number, number, number]),
        worldPositionsM: fk3.positions,
        worldRotations: fk3.worldRots,
        shortfallM: shortfall,
        iterations: 2,
      };
      if (shortfall < SHORT_ENOUGH_M) {
        return bestSolution;
      }
    }
  }

  let fk = forwardChain(body, jointIndices, rootWorldPosM, parentWorldRot, localRotations);

  for (let step = 0; step < FIXED_CHAIN_IK_STEPS; step++) {
    const gain = step < 4 ? 0.72 : 0.96;
    for (let k = nLinks - 1; k >= 0; k--) {
      const jIdx = jointIndices[k]!;
      const jointOrigin = fk.positions[k]!;
      const endEffector = fk.positions[nLinks]!;
      const curVec = vSub(endEffector, jointOrigin);
      const wantVec = vSub(targetWorldPosM, jointOrigin);
      if (vLen(curVec) < 1e-7 || vLen(wantVec) < 1e-7) continue;

      const parentRot = k === 0 ? parentWorldRot : fk.worldRots[k - 1]!;
      const invParent = qConj(parentRot);
      const curLocal = qTurn(curVec, invParent);
      const wantLocal = qTurn(wantVec, invParent);
      const fullDelta = qArc(curLocal, wantLocal);
      const dampedDelta = gain < 0.999
        ? qUnit([fullDelta[0] * gain, fullDelta[1] * gain, fullDelta[2] * gain, 1 - gain + fullDelta[3] * gain])
        : fullDelta;
      const candidate = qMul(dampedDelta, localRotations[k]!);
      localRotations[k] = clampRotationToLimits(candidate, body.joints[jIdx]!.record.limitsRad);
      fk = forwardChain(body, jointIndices, rootWorldPosM, parentWorldRot, localRotations);
    }
  }

  const finalEnd = fk.positions[nLinks]!;
  const finalShortfall = vLen(vSub(targetWorldPosM, finalEnd));
  if (bestSolution && bestSolution.shortfallM <= finalShortfall) {
    return bestSolution;
  }
  return {
    localRotations,
    worldPositionsM: fk.positions,
    worldRotations: fk.worldRots,
    shortfallM: finalShortfall,
    iterations: FIXED_CHAIN_IK_STEPS,
  };
}

export interface LookSolution {
  localRotations: [number, number, number, number][];
  offRad: number;
}

export function solveLookChain(
  body: CompiledBody,
  jointIndices: readonly number[],
  headOriginWorldM: Vec3,
  parentWorldRot: Quat,
  targetWorldPosM: Vec3 | undefined,
  idleAnglesRad: readonly [yawRad: number, pitchRad: number],
  baseShare = 0,
): LookSolution {
  let [yawRad, pitchRad] = idleAnglesRad;
  if (targetWorldPosM) {
    const towards = qTurn(vSub(targetWorldPosM, headOriginWorldM), qConj(parentWorldRot));
    yawRad = datan2(towards[1], towards[0]);
    pitchRad = -datan2(towards[2], vLen([towards[0], towards[1], 0]));
  }
  const count = jointIndices.length;
  const weights = jointIndices.map((_, i) => {
    const tipHeavy = 0.6 + (0.8 * (i + 1)) / count;
    const baseHeavy = 1.4 - (0.8 * i) / Math.max(1, count - 1);
    return tipHeavy + (baseHeavy - tipHeavy) * clamp(baseShare, 0, 1);
  });
  const whole = weights.reduce((s, w) => s + w, 0);
  const yaws = jointIndices.map((joint, i) => {
    const { min, max } = body.joints[joint]!.record.limitsRad;
    return clamp((yawRad * weights[i]!) / whole, min[2], max[2]);
  });
  const pitches = jointIndices.map((joint, i) => {
    const { min, max } = body.joints[joint]!.record.limitsRad;
    return clamp((pitchRad * weights[i]!) / whole, min[1], max[1]);
  });
  let remYaw = yawRad - yaws.reduce((s, v) => s + v, 0);
  let remPitch = pitchRad - pitches.reduce((s, v) => s + v, 0);
  for (let i = 0; i < count; i++) {
    const { min, max } = body.joints[jointIndices[i]!]!.record.limitsRad;
    if (Math.abs(remYaw) > 1e-5) {
      const nextY = clamp(yaws[i]! + remYaw, min[2], max[2]);
      remYaw -= nextY - yaws[i]!;
      yaws[i] = nextY;
    }
    if (Math.abs(remPitch) > 1e-5) {
      const nextP = clamp(pitches[i]! + remPitch, min[1], max[1]);
      remPitch -= nextP - pitches[i]!;
      pitches[i] = nextP;
    }
  }
  const turnedYaw = yaws.reduce((s, v) => s + v, 0);
  const turnedPitch = pitches.reduce((s, v) => s + v, 0);
  const localRotations = jointIndices.map((joint, i) =>
    clampRotationToLimits(qEulerZyx(yaws[i]!, pitches[i]!, 0), body.joints[joint]!.record.limitsRad),
  );
  return { localRotations, offRad: vLen([yawRad - turnedYaw, pitchRad - turnedPitch, 0]) };
}
