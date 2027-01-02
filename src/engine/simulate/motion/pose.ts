import { succeeded, unhandled, type Fault, type Result } from '../../../core/result';
import { jointRows } from './rows';
import {
  type MotionLevel,
  type PosedJoint,
  type SolvedFoot,
  type MotionTarget,
  type Unreached,
  type MotionCost,
  type LevelChoice,
  type PoseOptions,
  gaitReason,
  UNREACHED_M,
  UNREACHED_RAD,
  unreachedText,
} from './reach';
import type { GaitState } from '../../../makers/shared/motion/gait';
import { type WheelContactState, placeTrunk } from './trunk';
import type { CompiledBody, EnvironmentSpec } from '../../../makers/shared/motion/record';
import { smoothStep, vSub, qMul, qConj, qEulerZyx, vAdd, qTurn, vScale, qUnit, mix, clamp, datan2, dsin, TAU, dpow, PI, dcos, type Quat, qSlerp } from '../../../makers/shared/motion/det';
import { type MotionWay, evaluateWayAt } from '../../../makers/shared/motion/way';
import { type Moment, phase, rate, seconds } from '../../../universe/time/clock';
import { gazeAnglesRadAt } from './alive';
import { toU64 } from './spring';
import type { Ground } from './footholds';
import { windOver, sharedPhase, IDLE_BEAT_S, wingRate } from './rhythm';
import { JOINT_WORDS, setJoint } from '../../run/things/joints';
import { jointLimitMarginRad, clampRotationToLimits, solveChainIk, solveLookChain } from './limbs/ik';
import { solveFoldedLimb } from './limbs/fold';
import { rootAccelerations, solveSwingChain } from './swing';
import { swimWave, vogelWindPush } from '../../../makers/shared/motion/law.twin';
import { windFeltByOscillator } from '../../../makers/shared/motion/wind';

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

// source: ESTIMATE from films of walking horses, a lifted hoof trails by some forty degrees
const SOLE_TRAILS = 2;

const errorOfLevelM = (body: CompiledBody, level: MotionLevel): number =>
  ({ full: 0, coarse: body.secondaryExcursionM, mark: body.limbExcursionM })[level];

export function poseBodyAt(
  body: CompiledBody,
  way: MotionWay,
  env: EnvironmentSpec,
  t: Moment,
  options: PoseOptions = {},
): MotionPose {
  const heightM = env.groundHeightM;
  const ground: Ground<never> = (xM, yM) => succeeded(heightM ? heightM(xM, yM) : 0);
  const pose = poseBodyOn(body, way, env, t, ground, options);
  return pose.ok ? pose.value : unhandled(pose.error);
}

export function poseBodyOn<E extends Fault>(
  body: CompiledBody,
  way: MotionWay,
  env: EnvironmentSpec,
  t: Moment,
  heightAt: Ground<E>,
  options: PoseOptions = {},
): Result<MotionPose, E> {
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
  const ground: Ground<E> = (xM, yM) => { groundSamples++; return heightAt(xM, yM); };
  const waySample = evaluateWayAt(way, body, g, t);
  const wind = options.wind ?? windOver(env, body);
  const unifiedPhase = sharedPhase(body, env, g, wind, waySample, t);
  const reasons: string[] = [];
  const placed = placeTrunk({ way, body, ground, gravityMps2: g, seed, moment: t }, waySample, level !== 'mark');

  if (!placed.ok) return placed;
  const placement = placed.value;

  if (level === 'mark') {
    const root = body.joints[0]!, { worldPosM, gait } = placement;
    let worldRot = placement.worldRot;
    let markModes = 0;
    const swayChains = body.record.grounded && wind.speedMps > 0.05
      ? record.chains.filter((c): c is Extract<typeof c, { role: 'swing' }> => c.role === 'swing' && (c.kind === 'bough' || c.kind === 'rope'))
      : [];
    if (swayChains.length > 0) {
      const primaryChain = swayChains[0]!;
      const { modulusPa, densityKgM3 } = record.material;
      const airDensityKgM3 = env.airDensityKgM3 ?? 1.225;
      let peakWave = wind.waves[0];
      let peakAmp = -1;
      for (const w of wind.waves) {
        const amp = Math.hypot(w.amplitudeMps[0], w.amplitudeMps[1]);
        if (amp > peakAmp) { peakAmp = amp; peakWave = w; }
      }
      const dominantWind = peakWave ? { ...wind, waves: [peakWave] } : wind;
      let bendPerPush = 0;
      let naturalHz = 1.5;
      let damp = record.material.dampingRatio;
      if (primaryChain.kind === 'rope') {
        const idxs = primaryChain.joints.map(id => body.indexById.get(id)!);
        const totalLenM = Math.max(0.2, idxs.reduce((s, idx) => s + body.joints[idx]!.record.lengthM, 0));
        const r0 = body.joints[idxs[0]!]!.record.radiusM;
        naturalHz = primaryChain.naturalHz ?? (2.404826 / (2 * TAU)) * Math.sqrt(g / totalLenM);
        damp = primaryChain.dampingRatio ?? 0.15;
        bendPerPush = (0.5 * airDensityKgM3 * 1.1 * 2 * r0) / Math.max(1e-6, densityKgM3 * PI * r0 * r0 * g);
      } else {
        let sumChainBend = 0;
        let minHz = Infinity;
        for (const ch of swayChains) {
          const idxs = ch.joints.map(id => body.indexById.get(id)!);
          const totalLenM = Math.max(0.2, idxs.reduce((s, idx) => s + body.joints[idx]!.record.lengthM, 0));
          const r0 = body.joints[idxs[0]!]!.record.radiusM;
          // source: Blevins 1979, Formulas for Natural Frequency and Mode Shape, table 8-1: fundamental cantilevered rod mode.
          const hz = ch.naturalHz ?? (0.5596 * 0.5 * r0 * Math.sqrt(modulusPa / densityKgM3)) / (totalLenM * totalLenM);
          if (hz < minHz) { minHz = hz; damp = ch.dampingRatio ?? record.material.dampingRatio; }
          const areaM2 = ch.windAreaM2 ?? idxs.reduce((s, idx) => s + 2 * body.joints[idx]!.record.radiusM * body.joints[idx]!.record.lengthM, 0);
          const forcePerPushN = 0.5 * airDensityKgM3 * areaM2;
          let beyondM = totalLenM;
          let chBend = 0;
          for (const idx of idxs) {
            const j = body.joints[idx]!.record;
            chBend += (forcePerPushN * 0.5 * beyondM * j.lengthM) / Math.max(1e-6, modulusPa * 0.25 * PI * j.radiusM ** 4);
            beyondM -= j.lengthM;
          }
          sumChainBend += chBend;
        }
        naturalHz = Number.isFinite(minHz) ? minHz : 1.5;
        bendPerPush = (0.2 * sumChainBend) / swayChains.length;
      }
      const felt = windFeltByOscillator(dominantWind, worldPosM, t, naturalHz, damp);
      const push = vogelWindPush(felt);
      const maxTiltRad = Math.min(0.18, (0.35 * choice.errorM) / Math.max(0.5, body.heightM));
      const pitchRad = clamp(push[0]! * bendPerPush, -maxTiltRad, maxTiltRad);
      const rollRad = clamp(-push[1]! * bendPerPush, -maxTiltRad, maxTiltRad);
      const tilt = clampRotationToLimits(qEulerZyx(0, pitchRad, rollRad), root.record.limitsRad);
      worldRot = qUnit(qMul(worldRot, tilt));
      markModes = 1;
    }
    const engineJoints = new Float32Array(body.joints.length * JOINT_WORDS);
    for (let i = 0; i < body.joints.length; i++) setJoint(engineJoints, i, worldRot, root.restWorldM, vSub(worldPosM, root.restWorldM), 1);
    const localRot = qMul(qConj(qEulerZyx(waySample.yawRad, 0, 0)), worldRot);
    reasons.push(`level 'mark' (error <= ${choice.errorM.toFixed(3)} m), phase ${unifiedPhase.toFixed(4)}`);
    if (body.legs.length) reasons.push(gaitReason(body, gait, g));
    return succeeded({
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
      cost: { jointsSolved: 1, ikIterations: 0, groundSamples, oscillatorModes: markModes, windowSteps: 0, bytes: engineJoints.byteLength },
      reasons,
    });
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

    const sol = leg.limb
      ? solveFoldedLimb(body, leg.limb, leg.jointIndices, hipWorldPos, parentRot, foot.worldPosM, SOLE_TRAILS * swingFlex)
      : solveChainIk(body, leg.jointIndices, hipWorldPos, parentRot, foot.worldPosM, poleWorld, swingFlex);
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
        const [gazeYaw, gazePitch] = gazeAnglesRadAt(seconds(t), saccadePeriod, range * 0.55, toU64(seed ^ (firstIdx * 97 + 13)));
        const idleYaw = gazeYaw * (1 - 0.75 * waySample.grazeShare);
        const idleBasePitch = gazePitch * (1 - 0.75 * waySample.grazeShare);

        let rots: [number, number, number, number][];
        let offRad = 0;
        if (!lookTarget && waySample.grazeShare > 1e-4 && jIndices.length >= 2) {
          const neckIndices = jIndices.slice(0, -1);
          const headIdx = jIndices[jIndices.length - 1]!;
          const neckPitchRad = idleBasePitch + 1.44 * waySample.grazeShare;
          const neckSol = solveLookChain(body, neckIndices, headOrigin, parentRot, undefined, [idleYaw * 0.7, neckPitchRad], waySample.grazeShare);
          let curWorldRot: [number, number, number, number] = [parentRot[0], parentRot[1], parentRot[2], parentRot[3]];
          for (let k = 0; k < neckIndices.length; k++) {
            curWorldRot = qUnit(qMul(curWorldRot, neckSol.localRotations[k]!));
          }
          const snoutWorld = qTurn(body.joints[headIdx]!.restDirWorld, curWorldRot);
          const rootFwd = qTurn([1, 0, 0], parentRot);
          const fwdDot = snoutWorld[0] * rootFwd[0] + snoutWorld[1] * rootFwd[1];
          const snoutPitchDown = -datan2(snoutWorld[2], fwdDot);
          const wantSnoutPitch = mix(snoutPitchDown, 1.24, waySample.grazeShare);
          const headDeltaPitch = wantSnoutPitch - snoutPitchDown;
          const headRot = clampRotationToLimits(qEulerZyx(idleYaw * 0.3, headDeltaPitch, 0), body.joints[headIdx]!.record.limitsRad);
          rots = [...neckSol.localRotations, headRot];
        } else {
          const grazePitchRad = 1.25 * waySample.grazeShare;
          const solved = solveLookChain(body, jIndices, headOrigin, parentRot, lookTarget, [idleYaw, idleBasePitch + grazePitchRad], waySample.grazeShare);
          rots = solved.localRotations;
          offRad = solved.offRad;
        }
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

  const { engineJoints, posedJoints, comWorldM } = jointRows(body, worldPos, worldRots, localRots, waySample.yawRad);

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

  return succeeded({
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
  });
}
