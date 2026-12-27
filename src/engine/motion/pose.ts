import { phase, rate, type Moment } from '../../universe/time/clock';
import { JOINT_WORDS, setJoint } from '../things/joints';
import {
  PI,
  TAU,
  clamp,
  dcos,
  dpow,
  dsin,
  mix,
  qConj,
  qEulerZyx,
  qMul,
  qSlerp,
  qTurn,
  qUnit,
  smoothStep,
  vAdd,
  vScale,
  vSub,
  wanderAt,
  type Quat,
} from '../../makers/motion/det';
import { type GaitState } from '../../makers/motion/gait';
import { swimWave, wingBeatHz } from '../../makers/motion/law.twin';
import type { CompiledBody, EnvironmentSpec, WingChainRecord } from '../../makers/motion/record';
import { evaluateWayAt, type MotionWay, type WaySample } from '../../makers/motion/way';
import { makeWindField, type WindField } from '../../makers/motion/wind';
import type { FootContactState, Ground } from './footholds';
import { placeTrunk, type WheelContactState } from './trunk';
import { clampRotationToLimits, jointLimitMarginRad, solveChainIk, solveLookChain } from './ik';
import { rootAccelerations, solveSwingChain } from './swing';

export type MotionLevel = 'mark' | 'coarse' | 'full';

export type Unreached =
  | { kind: 'foot' | 'grasp'; chainId: string; shortM: number }
  | { kind: 'look'; chainId: string; offRad: number }
  | { kind: 'wheel'; chainId: string; gapM: number };

export interface LevelChoice {
  level: MotionLevel;
  errorM: number;
  errorPx: number;
  detailBlend: number;
}

export interface PosedJoint {
  index: number;
  id: string;
  parentIndex: number;
  worldPosM: [number, number, number];
  worldEndM: [number, number, number];
  worldRot: [number, number, number, number];
  localRot: [number, number, number, number];
  radiusM: number;
  limitMarginRad: number;
}

export interface SolvedFoot extends FootContactState {
  solvedWorldPosM: [number, number, number];
  ikShortfallM: number;
}

export interface MotionTarget {
  key: string;
  role: 'look' | 'grasp' | 'landing';
  worldPosM: [number, number, number];
  originWorldM: [number, number, number];
}

export interface MotionCost {
  jointsSolved: number;
  ikIterations: number;
  groundSamples: number;
  oscillatorModes: number;
  windowSteps: number;
  bytes: number;
}

export interface MotionPose {
  bodyId: string;
  level: MotionLevel;
  errorM: number;
  phase: number;
  strideStep: bigint;
  gait: GaitState;
  rootPosM: [number, number, number];
  rootRot: [number, number, number, number];
  comWorldM: [number, number, number];
  joints: readonly PosedJoint[];
  engineJoints: Float32Array;
  feet: readonly SolvedFoot[];
  wheels: readonly WheelContactState[];
  targets: readonly MotionTarget[];
  unreached: readonly Unreached[];
  swingBounds: readonly { chainId: string; windowSteps: number; boundM: number }[];
  cost: MotionCost;
  reasons: readonly string[];
}

export interface PoseOptions {
  level?: MotionLevel;
  distanceM?: number;
  focalPx?: number;
  maxErrorPx?: number;
  wind?: WindField;
}

export function chooseMotionLevel(
  body: CompiledBody,
  distanceM: number,
  focalPx: number,
  maxErrorPx = 1.0,
): LevelChoice {
  const dist = Math.max(0.01, distanceM);
  const pxOf = (errM: number) => (errM * focalPx) / dist;
  const secondaryPx = pxOf(body.secondaryExcursionM);
  const limbPx = pxOf(body.limbExcursionM);
  if (limbPx <= maxErrorPx) {
    return { level: 'mark', errorM: body.limbExcursionM, errorPx: limbPx, detailBlend: 0 };
  }
  if (secondaryPx <= maxErrorPx) {
    const blend = smoothStep(0.75 * maxErrorPx, 1.35 * maxErrorPx, limbPx);
    return { level: 'coarse', errorM: body.secondaryExcursionM, errorPx: secondaryPx, detailBlend: blend };
  }
  const blend = smoothStep(0.75 * maxErrorPx, 1.35 * maxErrorPx, secondaryPx);
  return { level: 'full', errorM: 0, errorPx: 0, detailBlend: blend };
}

const errorOfLevelM = (body: CompiledBody, level: MotionLevel): number =>
  ({ full: 0, coarse: body.secondaryExcursionM, mark: body.limbExcursionM })[level];

const windsOf = new WeakMap<EnvironmentSpec, WeakMap<CompiledBody, WindField>>();

function windOver(env: EnvironmentSpec, body: CompiledBody): WindField {
  let bodies = windsOf.get(env);
  if (!bodies) windsOf.set(env, bodies = new WeakMap());
  let wind = bodies.get(body);
  if (!wind) {
    bodies.set(body, wind = makeWindField({
      speedMps: env.windSpeedMps ?? 0,
      yawRad: env.windYawRad,
      roughness: env.windRoughness,
      canopyHeightM: env.canopyHeightM ?? Math.max(1, body.heightM),
      seed: env.seed ?? 1,
    }));
  }
  return wind;
}

const IDLE_BEAT_S = 2.5;

function sharedPhase(body: CompiledBody, env: EnvironmentSpec, gravityMps2: number, wind: WindField, way: WaySample, t: Moment): number {
  const { chains } = body.record;
  if (body.legs.length || chains.some(c => c.role === 'swim')) return way.stride.phase;
  const wing = chains.find(c => c.role === 'wing');
  return wing ? phase(t, wingRate(body, env, gravityMps2, wing)) : phase(t, wind.waves[0]!.turnRate);
}

const wingRate = (body: CompiledBody, env: EnvironmentSpec, gravityMps2: number, wing: WingChainRecord) =>
  rate(1 / Math.max(0.2, wingBeatHz(body.totalMassKg, gravityMps2, wing.spanM, wing.areaM2, env.airDensityKgM3 ?? 1.225)));

const UNREACHED_M = 1e-3;
const UNREACHED_RAD = 0.02;

function unreachedText(u: Unreached): string {
  switch (u.kind) {
    case 'foot':
    case 'grasp': return `${u.kind} ${u.chainId} is ${(u.shortM * 1000).toFixed(1)} mm short`;
    case 'look': return `${u.chainId} looks ${((u.offRad * 180) / PI).toFixed(0)} deg off`;
    case 'wheel': return `${u.chainId} stands ${(u.gapM * 1000).toFixed(1)} mm off the ground`;
  }
}

const gaitReason = (body: CompiledBody, gait: GaitState, gravityMps2: number): string =>
  `Froude ${gait.froude.toFixed(3)} (v=${gait.speedMps.toFixed(2)} m/s, h=${body.hipHeightM.toFixed(2)} m, g=${gravityMps2.toFixed(2)} m/s^2) -> '${gait.name}', stride ${gait.strideM.toFixed(2)} m, duty ${gait.duty.toFixed(2)}`;

export function poseBodyAt(
  body: CompiledBody,
  way: MotionWay,
  env: EnvironmentSpec,
  t: Moment,
  options: PoseOptions = {},
): MotionPose {
  const { record } = body;
  const g = Math.max(0.05, env.gravityMps2);
  const seed = env.seed ?? 1;
  const choice: LevelChoice = options.level
    ? { level: options.level, errorM: errorOfLevelM(body, options.level), errorPx: 0, detailBlend: 1 }
    : options.distanceM !== undefined && options.focalPx !== undefined
      ? chooseMotionLevel(body, options.distanceM, options.focalPx, options.maxErrorPx)
      : { level: 'full', errorM: 0, errorPx: 0, detailBlend: 1 };

  const level = choice.level;
  let groundSamples = 0;
  const heightM = env.groundHeightM;
  const ground: Ground = (xM, yM) => { groundSamples++; return heightM ? heightM(xM, yM) : 0; };
  const waySample = evaluateWayAt(way, body, g, t);
  const wind = options.wind ?? windOver(env, body);
  const unifiedPhase = sharedPhase(body, env, g, wind, waySample, t);
  const reasons: string[] = [];
  const placement = placeTrunk({ way, body, ground, gravityMps2: g, seed, moment: t }, waySample, level !== 'mark');

  if (level === 'mark') {
    const root = body.joints[0]!, { worldPosM, worldRot, gait } = placement;
    const engineJoints = new Float32Array(body.joints.length * JOINT_WORDS);
    for (let i = 0; i < body.joints.length; i++) setJoint(engineJoints, i, worldRot, root.restWorldM, vSub(worldPosM, root.restWorldM), 1);
    const localRot = qMul(qConj(qEulerZyx(waySample.yawRad, 0, 0)), worldRot);
    reasons.push(`level 'mark' (error <= ${choice.errorM.toFixed(3)} m), phase ${unifiedPhase.toFixed(4)}`);
    if (body.legs.length) reasons.push(gaitReason(body, gait, g));
    return {
      bodyId: record.id,
      level,
      errorM: choice.errorM,
      phase: unifiedPhase,
      strideStep: waySample.stride.stepBase,
      gait,
      rootPosM: worldPosM,
      rootRot: worldRot,
      comWorldM: vAdd(worldPosM, qTurn(vSub(body.comRestM, root.restWorldM), worldRot)),
      joints: [{
        index: 0,
        id: root.record.id,
        parentIndex: -1,
        worldPosM,
        worldEndM: vAdd(worldPosM, qTurn(vScale(root.restDirWorld, root.record.lengthM), worldRot)),
        worldRot,
        localRot,
        radiusM: root.record.radiusM,
        limitMarginRad: jointLimitMarginRad(localRot, root.record.limitsRad),
      }],
      engineJoints,
      feet: [],
      wheels: [],
      targets: [],
      unreached: [],
      swingBounds: [],
      cost: { jointsSolved: 1, ikIterations: 0, groundSamples, oscillatorModes: 0, windowSteps: 0, bytes: engineJoints.byteLength },
      reasons,
    };
  }

  const nJoints = body.joints.length;
  const localRots: [number, number, number, number][] = Array.from({ length: nJoints }, (_, i) =>
    clampRotationToLimits([0, 0, 0, 1], body.joints[i]!.record.limitsRad),
  );
  const worldPos: [number, number, number][] = Array.from({ length: nJoints }, () => [0, 0, 0]);
  const worldRots: [number, number, number, number][] = Array.from({ length: nJoints }, () => [0, 0, 0, 1]);

  localRots[0] = placement.worldRot;
  worldPos[0] = [placement.worldPosM[0], placement.worldPosM[1], placement.worldPosM[2]];
  worldRots[0] = placement.worldRot;

  const updateFkFrom = (startIdx = 1) => {
    for (let i = Math.max(1, startIdx); i < nJoints; i++) {
      const cj = body.joints[i]!;
      const pIdx = cj.parentIndex;
      const pRot = worldRots[pIdx]!;
      const pPos = worldPos[pIdx]!;
      worldPos[i] = vAdd(pPos, qTurn(cj.record.restOffsetM, pRot));
      worldRots[i] = qUnit(qMul(pRot, localRots[i]!));
    }
  };
  updateFkFrom(1);

  let ikIterations = 0;
  let oscillatorModes = 0;
  let windowSteps = 0;
  const unreached: Unreached[] = [];
  const accelerations = rootAccelerations(way, body, g);
  const targets: MotionTarget[] = [];
  const swingBounds: { chainId: string; windowSteps: number; boundM: number }[] = [];
  const movingShare = smoothStep(0, 0.25 * Math.sqrt(g * Math.max(0.05, body.hipHeightM)), waySample.speedMps);

  const swimming = smoothStep(0, body.record.trunkHalfLengthM, waySample.speedMps);
  const idlePhase = phase(t, rate(IDLE_BEAT_S));
  const sculled = (beat: (phaseShare: number) => number) => mix(0.25 * beat(idlePhase), beat(unifiedPhase), swimming);
  for (const chain of record.chains) {
    if (chain.role === 'swim' || chain.role === 'fin') {
      chain.joints.forEach((id, k) => {
        const jIdx = body.indexById.get(id)!;
        if (jIdx === 0) return;
        const turnBias = clamp(waySample.yawRateRadPerS * 0.3, -0.6, 0.6);
        const [yawAngle, rollAngle] = chain.role === 'swim'
          ? [clamp(3.2 * sculled(ph => swimWave((k + 1) / chain.joints.length, ph, chain.amplitudeShare / 0.1, turnBias, chain.eelShare)), -0.75, 0.75), 0]
          : [0, chain.side * chain.amplitudeShare * sculled(ph => dsin(TAU * (ph - 0.15 * k)))];
        localRots[jIdx] = clampRotationToLimits(qEulerZyx(yawAngle, 0, rollAngle), body.joints[jIdx]!.record.limitsRad);
      });
      updateFkFrom(1);
    } else if (chain.role === 'wing') {
      const ph = phase(t, wingRate(body, env, g, chain));
      // source: Nudds, Taylor & Thomas 2004, Proc. R. Soc. B 271:2071: stroke of 67 b^-0.24 degrees.
      const strokeAmp = Math.min(1.1, (67 * dpow(Math.max(0.1, chain.spanM), -0.24) * PI) / 180);
      const jIndices = chain.joints.map(id => body.indexById.get(id)!);
      for (let k = 0; k < jIndices.length; k++) {
        const jIdx = jIndices[k]!;
        const segU = (k + 1) / jIndices.length;
        const flap = 0.5 * strokeAmp * dcos(TAU * (ph - 0.1 * segU)) * (0.6 + 0.4 * segU);
        const fold = 0.45 * Math.max(0, -dsin(TAU * ph)) * segU;
        localRots[jIdx] = clampRotationToLimits(
          qEulerZyx(-fold * chain.side * 0.3, 0.18 * dsin(TAU * ph) * segU, flap * chain.side),
          body.joints[jIdx]!.record.limitsRad,
        );
      }
      updateFkFrom(1);
    } else if (chain.role === 'wheel') {
      const wc = placement.wheels.find(w => w.chainId === chain.id);
      if (wc) {
        if (chain.steerJoint) {
          const sIdx = body.indexById.get(chain.steerJoint)!;
          localRots[sIdx] = clampRotationToLimits(qEulerZyx(wc.steerAngleRad, 0, 0), body.joints[sIdx]!.record.limitsRad);
        }
        const aIdx = body.indexById.get(chain.axleJoint)!;
        localRots[aIdx] = clampRotationToLimits(qEulerZyx(0, wc.spinAngleRad, 0), body.joints[aIdx]!.record.limitsRad);
        updateFkFrom(1);
        const gapM = worldPos[aIdx]![2] - chain.radiusM - wc.worldContactM[2];
        if (Math.abs(gapM) > UNREACHED_M) unreached.push({ kind: 'wheel', chainId: chain.id, gapM });
      }
    }
  }

  const solvedFeet: SolvedFoot[] = [];
  for (let i = 0; i < body.legs.length; i++) {
    const leg = body.legs[i]!;
    const foot = placement.feet[i]!;
    const hipIdx = leg.jointIndices[0]!;
    const parentIdx = body.joints[hipIdx]!.parentIndex;
    const parentRot = parentIdx >= 0 ? worldRots[parentIdx]! : ([0, 0, 0, 1] as Quat);
    const hipWorldPos = worldPos[hipIdx]!;
    const poleWorld = qTurn(leg.chain.poleDir, placement.worldRot);
    const swingFlex = foot.down ? 0 : 0.35 * dsin(PI * foot.phaseInState);

    const sol = solveChainIk(body, leg.jointIndices, hipWorldPos, parentRot, foot.worldPosM, poleWorld, swingFlex);
    ikIterations += sol.iterations;
    for (let k = 0; k < leg.jointIndices.length; k++) {
      localRots[leg.jointIndices[k]!] = sol.localRotations[k]!;
    }
    updateFkFrom(hipIdx);

    const footJointIdx = leg.jointIndices[leg.jointIndices.length - 1]!;
    const solvedFootPos = worldPos[footJointIdx]!;
    solvedFeet.push({
      ...foot,
      solvedWorldPosM: [solvedFootPos[0], solvedFootPos[1], solvedFootPos[2]],
      ikShortfallM: sol.shortfallM,
    });
    if (sol.shortfallM > UNREACHED_M) unreached.push({ kind: 'foot', chainId: leg.chain.id, shortM: sol.shortfallM });
    if (leg.chain.lander) {
      targets.push({
        key: leg.chain.id,
        role: 'landing',
        worldPosM: foot.worldPosM,
        originWorldM: [hipWorldPos[0], hipWorldPos[1], hipWorldPos[2]],
      });
    }
  }

  for (const chain of record.chains) {
    if (chain.role !== 'arm') continue;
    const jIndices = chain.joints.map(id => body.indexById.get(id)!);
    const rootIdx = jIndices[0]!;
    const parentIdx = body.joints[rootIdx]!.parentIndex;
    const parentRot = parentIdx >= 0 ? worldRots[parentIdx]! : ([0, 0, 0, 1] as Quat);
    const armRootPos = worldPos[rootIdx]!;
    const targetPos = (chain.targetKey ? waySample.targets[chain.targetKey] : undefined) ?? waySample.targets.grasp;

    if (targetPos) {
      const poleWorld = qTurn(chain.poleDir, parentRot);
      const sol = solveChainIk(body, jIndices, armRootPos, parentRot, targetPos, poleWorld, 0);
      ikIterations += sol.iterations;
      for (let k = 0; k < jIndices.length; k++) {
        localRots[jIndices[k]!] = sol.localRotations[k]!;
      }
      updateFkFrom(rootIdx);
      if (sol.shortfallM > UNREACHED_M) unreached.push({ kind: 'grasp', chainId: chain.id, shortM: sol.shortfallM });
      targets.push({
        key: chain.targetKey ?? chain.id,
        role: 'grasp',
        worldPosM: [targetPos[0], targetPos[1], targetPos[2]],
        originWorldM: [armRootPos[0], armRootPos[1], armRootPos[2]],
      });
    } else if (level === 'full') {
      const sideSign = body.joints[rootIdx]!.restWorldM[1] >= 0 ? 1 : -1;
      const swingPitch = 0.28 * movingShare * dsin(TAU * (unifiedPhase + (sideSign > 0 ? 0.5 : 0)));
      localRots[rootIdx] = clampRotationToLimits(qEulerZyx(0, swingPitch, 0), body.joints[rootIdx]!.record.limitsRad);
      updateFkFrom(rootIdx);
    }
  }

  const isPrimaryGrounded = !!record.grounded;
  if (level === 'full' || isPrimaryGrounded) {
    const secondaryWeight = isPrimaryGrounded ? 1.0 : choice.detailBlend;

    for (const chain of record.chains) {
      if (chain.role === 'look') {
        const jIndices = chain.joints.map(id => body.indexById.get(id)!);
        const firstIdx = jIndices[0]!;
        const parentIdx = body.joints[firstIdx]!.parentIndex;
        const parentRot = parentIdx >= 0 ? worldRots[parentIdx]! : ([0, 0, 0, 1] as Quat);
        const headOrigin = worldPos[firstIdx]!;
        const lookTarget = (chain.targetKey ? waySample.targets[chain.targetKey] : undefined) ?? waySample.targets.look;

        const saccadePeriod = Math.max(0.8, chain.meanSaccadeS ?? 3.0);
        const range = chain.rangeRad ?? 0.7;
        const idleYaw = range * 0.45 * wanderAt(t, saccadePeriod, seed, `motion.gaze-y-${chain.id}`);
        const idlePitch = range * 0.2 * wanderAt(t, saccadePeriod, seed, `motion.gaze-p-${chain.id}`) + 0.55 * waySample.grazeShare;

        const { localRotations: rots, offRad } = solveLookChain(body, jIndices, headOrigin, parentRot, lookTarget, [idleYaw, idlePitch]);
        for (let k = 0; k < jIndices.length; k++) {
          const restQ = localRots[jIndices[k]!]!;
          localRots[jIndices[k]!] = clampRotationToLimits(qSlerp(restQ, rots[k]!, secondaryWeight), body.joints[jIndices[k]!]!.record.limitsRad);
        }
        updateFkFrom(firstIdx);
        if (lookTarget) {
          if (offRad > UNREACHED_RAD) unreached.push({ kind: 'look', chainId: chain.id, offRad });
          targets.push({
            key: chain.targetKey ?? chain.id,
            role: 'look',
            worldPosM: [lookTarget[0], lookTarget[1], lookTarget[2]],
            originWorldM: [headOrigin[0], headOrigin[1], headOrigin[2]],
          });
        }
      } else if (chain.role === 'swing') {
        if (level === 'coarse' && chain.kind !== 'bough' && chain.kind !== 'rope') continue;
        const jIndices = chain.joints.map(id => body.indexById.get(id)!);
        const firstIdx = jIndices[0]!;
        const parentIdx = body.joints[firstIdx]!.parentIndex;
        const parentRot = parentIdx >= 0 ? worldRots[parentIdx]! : ([0, 0, 0, 1] as Quat);
        const chainOrigin = worldPos[firstIdx]!;
        const sw = solveSwingChain(chain, body, accelerations, env, wind, t, chainOrigin, parentRot, unifiedPhase, movingShare);
        oscillatorModes += sw.oscillatorModes;
        windowSteps += sw.windowSteps;
        if (sw.windowSteps > 0) {
          swingBounds.push({ chainId: chain.id, windowSteps: sw.windowSteps, boundM: sw.truncationBoundM });
        }
        for (let k = 0; k < jIndices.length; k++) {
          const restQ = localRots[jIndices[k]!]!;
          localRots[jIndices[k]!] = clampRotationToLimits(qSlerp(restQ, sw.localRotations[k]!, secondaryWeight), body.joints[jIndices[k]!]!.record.limitsRad);
        }
        updateFkFrom(firstIdx);
      }
    }
  }

  const engineJoints = new Float32Array(nJoints * JOINT_WORDS);
  const posedJoints: PosedJoint[] = [];
  let comX = 0, comY = 0, comZ = 0;

  for (let i = 0; i < nJoints; i++) {
    const cj = body.joints[i]!;
    const wPos = worldPos[i]!;
    const wRot = worldRots[i]!;
    const endPos = vAdd(wPos, qTurn(vScale(cj.restDirWorld, cj.record.lengthM), wRot));
    const margin = i === 0
      ? jointLimitMarginRad(qMul(qConj(qEulerZyx(waySample.yawRad, 0, 0)), wRot), cj.record.limitsRad)
      : jointLimitMarginRad(localRots[i]!, cj.record.limitsRad);

    const by = vSub(wPos, cj.restWorldM);
    setJoint(engineJoints, i, wRot, cj.restWorldM, by, 1);

    const segMid = vAdd(wPos, qTurn(vScale(cj.restDirWorld, 0.5 * cj.record.lengthM), wRot));
    comX += cj.massKg * segMid[0];
    comY += cj.massKg * segMid[1];
    comZ += cj.massKg * segMid[2];

    posedJoints.push({
      index: i,
      id: cj.record.id,
      parentIndex: cj.parentIndex,
      worldPosM: wPos,
      worldEndM: endPos,
      worldRot: wRot,
      localRot: localRots[i]!,
      radiusM: cj.record.radiusM,
      limitMarginRad: margin,
    });
  }

  const comWorldM: [number, number, number] = [comX / body.totalMassKg, comY / body.totalMassKg, comZ / body.totalMassKg];

  reasons.push(
    `level '${level}' (error <= ${choice.errorM.toFixed(4)} m), phase ${unifiedPhase.toFixed(4)}`,
  );
  if (body.legs.length) {
    const downCount = solvedFeet.filter(f => f.down).length;
    reasons.push(`${gaitReason(body, placement.gait, g)}, ${downCount}/${body.legs.length} feet bearing`);
  }
  if (Math.abs(placement.slopePitchRad) > 0.02 || Math.abs(placement.slopeRollRad) > 0.02) {
    reasons.push(
      `terrain slope pitch ${(placement.slopePitchRad * 180 / PI).toFixed(1)} deg, roll ${(placement.slopeRollRad * 180 / PI).toFixed(1)} deg, hip crouch ${(placement.crouchM * 1000).toFixed(1)} mm`,
    );
  }
  reasons.push(...unreached.map(unreachedText));
  if (targets.length) {
    reasons.push(`active IK targets: ${targets.map(tg => `${tg.role}:${tg.key}`).join(', ')}`);
  }
  if (swingBounds.length) {
    const worstBound = Math.max(...swingBounds.map(b => b.boundM));
    reasons.push(`bounded oscillator window (${windowSteps} grid steps of 1/32 s): omitted history <= ${(worstBound * 1000).toFixed(4)} mm`);
  }

  return {
    bodyId: record.id,
    level,
    errorM: choice.errorM,
    phase: unifiedPhase,
    strideStep: waySample.stride.stepBase,
    gait: placement.gait,
    rootPosM: worldPos[0]!,
    rootRot: worldRots[0]!,
    comWorldM,
    joints: posedJoints,
    engineJoints,
    feet: solvedFeet,
    wheels: placement.wheels,
    targets,
    unreached,
    swingBounds,
    cost: {
      jointsSolved: level === 'coarse' ? Math.max(1, body.legs.reduce((s, l) => s + l.jointIndices.length, 1)) : nJoints,
      ikIterations,
      groundSamples,
      oscillatorModes,
      windowSteps,
      bytes: engineJoints.byteLength,
    },
    reasons,
  };
}
