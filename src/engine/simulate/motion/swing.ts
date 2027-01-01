import { SECOND, phase, rate, seconds, window, type Moment } from '../../../universe/time/clock';
import { earFlickAt } from './alive';
import { toU64 } from './spring';
import {
  PI,
  TAU,
  clamp,
  dcos,
  dexp,
  dsin,
  ease5,
  hermiteVec3,
  qArc,
  qConj,
  qEulerZyx,
  qMul,
  qTurn,
  qUnit,
  vLen,
  vScale,
  vSub,
  type Quat,
  type Vec3,
} from '../../../makers/shared/motion/det';
import { vogelWindPush } from '../../../makers/shared/motion/law.twin';
import type { CompiledBody, EnvironmentSpec, SwingChainRecord } from '../../../makers/shared/motion/record';
import { evaluateWayAt, type MotionWay } from '../../../makers/shared/motion/way';
import { hangingRopePointAt, leafFlutterAnglesRad, windFeltByOscillator, type WindField } from '../../../makers/shared/motion/wind';
import { clampRotationToLimits } from './limbs/ik';

const SWING_STEP_TICKS: Moment = SECOND >> 5n;
const SWING_STEP_S = 1 / 32;
const TAPER_STEPS = 8;
// source: ESTIMATE, the sway of a tail is given for three pieces and is shared out among more
const SWAYED_PIECES = 3;

interface Damped { decayPerS: number; ringRadPerS: number }

function damped(naturalHz: number, dampingRatio: number, dragPerS: number): Damped {
  const natural = Math.max(0.2, TAU * naturalHz);
  const ratio = clamp(dampingRatio + (0.5 * dragPerS) / natural, 0.02, 0.99);
  return { decayPerS: ratio * natural, ringRadPerS: natural * Math.sqrt(1 - ratio * ratio) };
}

// source: x'' + 2 decay x' + w0^2 x = -a answers a kick with exp(-decay s) sin(ring s) / ring; its integral from windowS on is at most this, for |a| up to maxRootAccelMps2.
function swingTruncationBoundM(naturalHz: number, dampingRatio: number, dragPerS: number, windowS: number, maxRootAccelMps2: number): number {
  const { decayPerS, ringRadPerS } = damped(naturalHz, dampingRatio, dragPerS);
  return (maxRootAccelMps2 / (decayPerS * ringRadPerS)) * dexp(-decayPerS * windowS);
}

function windowStepsFor({ decayPerS }: Damped): number {
  return clamp(Math.ceil(9.5 / (decayPerS * SWING_STEP_S)), 24, 256);
}

export type RootAccelerations = (gridStep: bigint) => readonly [number, number, number];

export function rootAccelerations(way: MotionWay, body: CompiledBody, gravityMps2: number): RootAccelerations {
  const kept = new Map<bigint, readonly [number, number, number]>();
  return step => {
    let had = kept.get(step);
    if (!had) {
      const s = evaluateWayAt(way, body, gravityMps2, step * SWING_STEP_TICKS - (SWING_STEP_TICKS >> 1n));
      const cy = dcos(s.yawRad), sy = dsin(s.yawRad), across = s.speedMps * s.yawRateRadPerS;
      kept.set(step, had = [cy * s.accelMps2 - sy * across, sy * s.accelMps2 + cy * across, s.climbAccelMps2]);
    }
    return had;
  };
}

export interface TrailingBehind { offsetM: [number, number, number]; windowSteps: number; boundM: number }

export function trailingBehind(accelerations: RootAccelerations, t: Moment, naturalHz: number, dampingRatio: number, dragPerS: number): TrailingBehind {
  const oscillator = damped(naturalHz, dampingRatio, dragPerS);
  const windowSteps = windowStepsFor(oscillator);
  const weights = Array.from({ length: windowSteps }, (_, j) => {
    const ageS = (j + 0.5) * SWING_STEP_S;
    return (-SWING_STEP_S * ease5((windowSteps - j) / TAPER_STEPS) * dexp(-oscillator.decayPerS * ageS) * dsin(oscillator.ringRadPerS * ageS)) / oscillator.ringRadPerS;
  });
  const { number: grid, share } = window(t, SWING_STEP_TICKS);
  let strongest = 0;
  const offsetAt = (step: bigint): [number, number, number] => {
    let x = 0, y = 0, z = 0;
    weights.forEach((weight, j) => {
      const a = accelerations(step - BigInt(j));
      x += weight * a[0]; y += weight * a[1]; z += weight * a[2];
      strongest = Math.max(strongest, vLen(a));
    });
    return [x, y, z];
  };
  const before = offsetAt(grid - 1n), from = offsetAt(grid), to = offsetAt(grid + 1n), after = offsetAt(grid + 2n);
  const rate = 0.5 / SWING_STEP_S;
  return {
    offsetM: hermiteVec3(from, vScale(vSub(to, before), rate), to, vScale(vSub(after, from), rate), SWING_STEP_S, share),
    windowSteps,
    boundM: swingTruncationBoundM(naturalHz, dampingRatio, dragPerS, (windowSteps - TAPER_STEPS) * SWING_STEP_S, strongest),
  };
}

export interface SwingSolveResult {
  localRotations: [number, number, number, number][];
  oscillatorModes: number;
  windowSteps: number;
  truncationBoundM: number;
}

export function solveSwingChain(
  chain: SwingChainRecord,
  body: CompiledBody,
  accelerations: RootAccelerations,
  env: EnvironmentSpec,
  wind: WindField,
  t: Moment,
  chainRootWorldM: Vec3,
  parentWorldRot: Quat,
  stridePhase: number,
  movingShare: number,
): SwingSolveResult {
  const jointIndices = chain.joints.map(id => body.indexById.get(id)!);
  const count = jointIndices.length;

  const g = Math.max(0.05, env.gravityMps2);
  const totalLenM = jointIndices.reduce((s, idx) => s + body.joints[idx]!.record.lengthM, 0);
  const firstJoint = body.joints[jointIndices[0]!]!;
  const seed = env.seed ?? 1;

  const airDensityKgM3 = env.airDensityKgM3 ?? 1.225;

  if (chain.kind === 'bough') {
    const { modulusPa, densityKgM3 } = body.record.material;
    // source: Blevins 1979, Formulas for Natural Frequency and Mode Shape, table 8-1: a clamped round rod, 1.875^2 / (2 pi) (r / 2) sqrt(E / density) / L^2.
    const naturalHz = chain.naturalHz ?? (0.5596 * 0.5 * firstJoint.record.radiusM * Math.sqrt(modulusPa / densityKgM3)) / (totalLenM * totalLenM);
    const damp = chain.dampingRatio ?? body.record.material.dampingRatio;
    const felt = windFeltByOscillator(wind, chainRootWorldM, t, naturalHz, damp);
    const push = vogelWindPush(felt);
    const forcePerPushN = 0.5 * airDensityKgM3 * (chain.windAreaM2 ?? jointIndices.reduce((s, idx) => s + 2 * body.joints[idx]!.record.radiusM * body.joints[idx]!.record.lengthM, 0));
    let beyondM = totalLenM;

    const rots: [number, number, number, number][] = [];
    let curWorldRot: [number, number, number, number] = [parentWorldRot[0], parentWorldRot[1], parentWorldRot[2], parentWorldRot[3]];
    for (let i = 0; i < count; i++) {
      const j = body.joints[jointIndices[i]!]!;
      const { lengthM, radiusM } = j.record;
      // source: Euler and Bernoulli's beam: a length bends by moment * length / (E I), I = pi r^4 / 4, the load at the middle of what lies beyond.
      const bendPerPush = (forcePerPushN * 0.5 * beyondM * lengthM) / (modulusPa * 0.25 * PI * radiusM * radiusM * radiusM * radiusM);
      beyondM -= lengthM;
      const localBend = qTurn([-push[1]! * bendPerPush, push[0]! * bendPerPush, 0], qConj(curWorldRot));
      let flutterRoll = 0, flutterPitch = 0;
      if (i === count - 1) {
        const fl = leafFlutterAnglesRad(wind, chainRootWorldM, t, seed ^ (jointIndices[i]! * 131));
        flutterRoll = 0.18 * fl[0];
        flutterPitch = 0.18 * fl[1];
      }
      const q = clampRotationToLimits(
        qEulerZyx(localBend[2], localBend[1] + flutterPitch, localBend[0] + flutterRoll),
        j.record.limitsRad,
      );
      rots.push(q);
      curWorldRot = qUnit(qMul(curWorldRot, q));
    }
    return { localRotations: rots, oscillatorModes: wind.waves.length, windowSteps: 0, truncationBoundM: 0 };
  }

  if (chain.kind === 'rope') {
    const baseHz = chain.naturalHz ?? (2.404826 / (2 * TAU)) * Math.sqrt(g / Math.max(0.1, totalLenM));
    const damp = chain.dampingRatio ?? 0.15;
    const drag = chain.dragPerS ?? 0.8;
    const { radiusM } = firstJoint.record;
    // source: Hoerner 1965, Fluid-Dynamic Drag, ch. 3: a round rod across the wind has a drag of 1.1; against it the rope's weight.
    const leanPerPush = (0.5 * airDensityKgM3 * 1.1 * 2 * radiusM) / (body.record.material.densityKgM3 * PI * radiusM * radiusM * g);
    const trailing = trailingBehind(accelerations, t, baseHz, damp, drag);

    const rots: [number, number, number, number][] = [];
    let curWorldRot: [number, number, number, number] = [parentWorldRot[0], parentWorldRot[1], parentWorldRot[2], parentWorldRot[3]];
    let prevPt: Vec3 = [0, 0, 0];

    for (let i = 0; i < count; i++) {
      const j = body.joints[jointIndices[i]!]!;
      const s1 = (i + 1) / count;
      const windPt = hangingRopePointAt(wind, chainRootWorldM, t, totalLenM, g, leanPerPush, s1);
      const curPt: Vec3 = [
        windPt[0] + trailing.offsetM[0] * s1,
        windPt[1] + trailing.offsetM[1] * s1,
        windPt[2],
      ];
      const segWorldDir = vSub(curPt, prevPt);
      const segLocalWant = qTurn(segWorldDir, qConj(curWorldRot));
      const rawQ = qArc(j.restDirWorld, segLocalWant);
      const q = clampRotationToLimits(rawQ, j.record.limitsRad);
      rots.push(q);
      curWorldRot = qUnit(qMul(curWorldRot, q));
      prevPt = curPt;
    }
    return {
      localRotations: rots,
      oscillatorModes: 3 * wind.waves.length,
      windowSteps: trailing.windowSteps,
      truncationBoundM: trailing.boundM,
    };
  }

  const naturalHz = chain.naturalHz ?? clamp(0.8 * Math.sqrt(g / Math.max(0.08, totalLenM)), 0.8, 6.0);
  const damp = chain.dampingRatio ?? 0.32;
  const drag = chain.dragPerS ?? 1.8;
  const trailing = trailingBehind(accelerations, t, naturalHz, damp, drag);
  const feltWind: Vec3 = wind.speedMps > 0.05 ? windFeltByOscillator(wind, chainRootWorldM, t, naturalHz, damp) : [0, 0, 0];

  const idlePh = phase(t, rate(chain.kind === 'ear' ? 3.7 : 5.3));
  const flickPulse = chain.kind === 'ear'
    ? earFlickAt(seconds(t), 3.5, toU64(seed ^ (jointIndices[0]! * 131))) * 0.55 * (1 - 0.6 * movingShare)
    : 0.14 * dsin(TAU * (idlePh + 0.17 * jointIndices[0]!));

  const rots: [number, number, number, number][] = [], each = Math.min(1, SWAYED_PIECES / count);
  let curWorldRot: [number, number, number, number] = [parentWorldRot[0], parentWorldRot[1], parentWorldRot[2], parentWorldRot[3]];

  for (let i = 0; i < count; i++) {
    const j = body.joints[jointIndices[i]!]!;
    const s = (i + 1) / count;
    const gaitYaw = chain.kind === 'ear'
      ? 0
      : 0.16 * movingShare * s * dsin(TAU * (stridePhase - 0.25 * s));
    const gaitPitch = 0.07 * movingShare * s * dsin(TAU * (2 * stridePhase - 0.3 * s));
    const inertiaLocal = qTurn(trailing.offsetM, qConj(curWorldRot));
    const windLocal = qTurn(feltWind, qConj(curWorldRot));
    const invLen = 1 / Math.max(0.12, totalLenM);

    const yaw = gaitYaw + flickPulse * s + clamp(inertiaLocal[1] * invLen * 0.8, -0.6, 0.6) + windLocal[1] * 0.015 * s;
    const pitch = gaitPitch - clamp(inertiaLocal[2] * invLen * 0.6, -0.5, 0.5) - windLocal[0] * 0.012 * s;
    const roll = clamp(-inertiaLocal[1] * invLen * 0.25, -0.35, 0.35);

    const q = clampRotationToLimits(qEulerZyx(each * yaw, each * pitch, each * roll), j.record.limitsRad);
    rots.push(q);
    curWorldRot = qUnit(qMul(curWorldRot, q));
  }

  return {
    localRotations: rots,
    oscillatorModes: 2 + (wind.speedMps > 0.05 ? wind.waves.length : 0),
    windowSteps: trailing.windowSteps,
    truncationBoundM: trailing.boundM,
  };
}
