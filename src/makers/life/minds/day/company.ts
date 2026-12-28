import { SECOND, type Moment } from '../../../../universe/time/clock';
import { floorDiv } from './grid';
import {
  addVec3,
  dotVec3,
  easeQuintic,
  easeQuinticSlope,
  flatVec3,
  hermiteVec3,
  hermiteVelocityVec3,
  hypot2,
  lengthVec3,
  mixScalar,
  mixVec3,
  scaleVec3,
  smoothStep,
  subVec3,
  tanhDet,
  wanderWave,
  ZERO_VEC3,
  type Vec3M,
} from '../math';
import type { KinematicState } from './meetings';
import { errandWaveM, seatOnGroundM } from '../places';

// source: 30 Hz reaction grid, 8 s (240 step) memoryless blocks with 8 s run-up and 1 s (30 step) quintic join (OLD-exact-minds company.rs & block.rs)
const COMPANY_HZ = 30;
const STEP_S = 1 / COMPANY_HZ;
const COMPANY_BLOCK_STEPS = 240;
const COMPANY_LEAD_STEPS = 240;
const COMPANY_JOIN_STEPS = 30;

export interface CompanyLaw {
  readonly spacingM: number;
  readonly cruiseSpeedMps: number;
  readonly topSpeedMps: number;
  readonly pullRadPerS: number;
  readonly alignPerS: number;
  readonly repelMps2: number;
  readonly whimMps2: number;
  readonly muscleLagS: number;
  readonly onGround: boolean;
}

export interface CompanyThreat {
  readonly positionM: Vec3M;
  readonly fearRadiusM: number;
}

export interface CompanyPlainTarget {
  readonly positionM: Vec3M;
  readonly velocityMps: Vec3M;
  readonly present: boolean;
}

export interface CompanyScript {
  readonly count: number;
  readonly law: CompanyLaw;
  readonly seed: number;
  plainAtStep(slotIndex: number, stepNumber: bigint): CompanyPlainTarget;
  threatsAtStep(stepNumber: bigint): readonly CompanyThreat[];
  slopePushAtM(xM: number, yM: number): Vec3M;
  heightAtM(xM: number, yM: number): number;
}

export interface CompanyBlock {
  readonly blockNumber: bigint;
  readonly count: number;
  readonly states: readonly KinematicState[];
  readonly stepsComputed: number;
}

// source: C1 compactly supported quartic kernel (1 - x^2)^2 -> 0 smoothly at x = 1 (OLD-exact-minds company.rs::near)
function nearKernel(ratio: number): number {
  if (ratio >= 1) return 0;
  const k = 1 - ratio * ratio;
  return k * k;
}

function absentPositionM(slotIndex: number): Vec3M {
  return [1e7 + 1e4 * slotIndex, 1e7, 0];
}

export const stepMomentOf = (stepNumber: bigint): Moment => floorDiv(stepNumber * SECOND, BigInt(COMPANY_HZ));

export function momentToCompanyStep(time: Moment): { stepNumber: bigint; share: number } {
  const scaled = time * BigInt(COMPANY_HZ);
  const stepNumber = floorDiv(scaled, SECOND);
  const rem = scaled - stepNumber * SECOND;
  return { stepNumber, share: Number(rem) / Number(SECOND) };
}

function pushMemberMps2(
  law: CompanyLaw,
  slotIndex: number,
  current: readonly KinematicState[],
  target: CompanyPlainTarget,
  whim: Vec3M,
  threats: readonly CompanyThreat[],
  slopePush: Vec3M,
): { accMps2: Vec3M; alarm: number } {
  const me = current[slotIndex]!;
  let repelSum = ZERO_VEC3;
  let alignSum = ZERO_VEC3;
  let weightSum = 0;
  const neighborRange = 2.6 * law.spacingM;
  const rangeSq = neighborRange * neighborRange;

  for (let j = 0; j < current.length; j++) {
    if (j === slotIndex) continue;
    const other = current[j]!;
    if (other.positionM[0] > 5e6) continue;
    const diff = subVec3(me.positionM, other.positionM);
    const d2 = dotVec3(diff, diff);
    if (d2 >= rangeSq) continue;
    const d = Math.sqrt(d2);
    const w = nearKernel(d / neighborRange);
    alignSum = addVec3(alignSum, subVec3(other.velocityMps, me.velocityMps), w);
    weightSum += w;
    const closeWeight = nearKernel(d / (1.15 * law.spacingM));
    const softened = Math.sqrt(d2 + 0.04 * law.spacingM * law.spacingM);
    repelSum = addVec3(repelSum, diff, closeWeight / Math.max(1e-6, softened));
  }

  let alarm = 0;
  let fleeSum = ZERO_VEC3;
  for (const threat of threats) {
    const diff = subVec3(me.positionM, threat.positionM);
    const dist = hypot2(diff[0], diff[1]);
    const strength = nearKernel(Math.min(1, dist / Math.max(1, threat.fearRadiusM)));
    if (strength <= 0) continue;
    fleeSum = addVec3(fleeSum, diff, strength / (dist + 0.1 * threat.fearRadiusM));
    if (strength > alarm) alarm = strength;
  }

  const wPull = law.pullRadPerS;
  let rawAcc = addVec3(
    addVec3(
      addVec3(
        addVec3(
          addVec3(
            scaleVec3(subVec3(target.positionM, me.positionM), wPull * wPull),
            subVec3(target.velocityMps, me.velocityMps),
            2 * wPull,
          ),
          repelSum,
          law.repelMps2,
        ),
        alignSum,
        law.alignPerS / (1 + weightSum),
      ),
      whim,
      law.whimMps2,
    ),
    addVec3(scaleVec3(fleeSum, 2.2 * law.topSpeedMps), slopePush),
  );

  if (law.onGround) {
    rawAcc = flatVec3(rawAcc);
  }
  const maxAcc = mixScalar(3.0 + 2.0 * law.cruiseSpeedMps, 1.6 * law.topSpeedMps, alarm);
  const accLen = lengthVec3(rawAcc);
  const smoothScale = maxAcc / Math.sqrt(maxAcc * maxAcc + accLen * accLen);
  return { accMps2: scaleVec3(rawAcc, smoothScale), alarm };
}

export function buildCompanyBlock(script: CompanyScript, blockNumber: bigint): CompanyBlock {
  const count = script.count;
  const law = script.law;
  const blockFirstStep = blockNumber * BigInt(COMPANY_BLOCK_STEPS);
  const startStep = blockFirstStep - BigInt(COMPANY_LEAD_STEPS);
  const recordFromStep = blockFirstStep - BigInt(COMPANY_JOIN_STEPS);
  const endStep = (blockNumber + 1n) * BigInt(COMPANY_BLOCK_STEPS) + 1n;

  let current: KinematicState[] = [];
  for (let i = 0; i < count; i++) {
    const plain = script.plainAtStep(i, startStep);
    current.push(
      plain.present
        ? { positionM: plain.positionM, velocityMps: plain.velocityMps, accelerationMps2: ZERO_VEC3 }
        : { positionM: absentPositionM(i), velocityMps: ZERO_VEC3, accelerationMps2: ZERO_VEC3 },
    );
  }

  const totalSavedSteps = COMPANY_BLOCK_STEPS + COMPANY_JOIN_STEPS + 2;
  const saved: KinematicState[] = new Array(totalSavedSteps * count);
  let writeOffset = 0;

  for (let step = startStep; step <= endStep; step++) {
    if (step >= recordFromStep) {
      for (let i = 0; i < count; i++) {
        saved[writeOffset++] = current[i]!;
      }
    }
    if (step === endStep) break;

    const nextTargets: CompanyPlainTarget[] = new Array(count);
    for (let i = 0; i < count; i++) {
      nextTargets[i] = script.plainAtStep(i, step + 1n);
    }
    const threats = script.threatsAtStep(step);
    const wrappedTimeS = Number(step & 0xffffffn) / COMPANY_HZ;
    const next: KinematicState[] = new Array(count);

    for (let i = 0; i < count; i++) {
      const me = current[i]!;
      const target = nextTargets[i]!;
      if (!target.present) {
        next[i] = { positionM: absentPositionM(i), velocityMps: ZERO_VEC3, accelerationMps2: ZERO_VEC3 };
        continue;
      }
      if (me.positionM[0] > 5e6) {
        next[i] = { positionM: target.positionM, velocityMps: target.velocityMps, accelerationMps2: ZERO_VEC3 };
        continue;
      }

      const moveActivation = smoothStep(0.35, 1.0, lengthVec3(target.velocityMps));
      const memberSeed = (script.seed ^ (60 + i * 17)) >>> 0;
      const whim: Vec3M = moveActivation > 0
        ? scaleVec3(
            addVec3(
              [wanderWave(wrappedTimeS, memberSeed), wanderWave(wrappedTimeS, memberSeed ^ 0x55), 0],
              errandWaveM(seatOnGroundM(i, law.spacingM), law.spacingM, 2 * wrappedTimeS, script.seed),
              1.6,
            ),
            moveActivation,
          )
        : ZERO_VEC3;

      const slopePush = law.onGround ? scaleVec3(script.slopePushAtM(me.positionM[0], me.positionM[1]), 0.25) : ZERO_VEC3;
      const { accMps2, alarm } = pushMemberMps2(law, i, current, target, whim, threats, slopePush);
      const laggedAcc = addVec3(me.accelerationMps2, subVec3(accMps2, me.accelerationMps2), STEP_S / (law.muscleLagS + STEP_S));
      let vel = addVec3(me.velocityMps, laggedAcc, STEP_S);

      const plainSpeed = lengthVec3(target.velocityMps);
      const speedCap = Math.max(1.15 * plainSpeed, mixScalar(1.6 * Math.max(law.cruiseSpeedMps, plainSpeed), law.topSpeedMps, alarm));
      const curSpeed = lengthVec3(vel);
      const softKnee = 0.85 * speedCap;
      if (curSpeed > softKnee && speedCap > softKnee) {
        const capped = softKnee + (speedCap - softKnee) * tanhDet((curSpeed - softKnee) / (speedCap - softKnee));
        vel = scaleVec3(vel, capped / curSpeed);
      }

      const nx = me.positionM[0] + 0.5 * (me.velocityMps[0] + vel[0]) * STEP_S;
      const ny = me.positionM[1] + 0.5 * (me.velocityMps[1] + vel[1]) * STEP_S;
      const nz = law.onGround ? script.heightAtM(nx, ny) : me.positionM[2] + 0.5 * (me.velocityMps[2] + vel[2]) * STEP_S;
      next[i] = {
        positionM: [nx, ny, nz],
        velocityMps: law.onGround ? [vel[0], vel[1], 0] : vel,
        accelerationMps2: laggedAcc,
      };
    }
    current = next;
  }

  return {
    blockNumber,
    count,
    states: saved,
    stepsComputed: Number(endStep - startStep) * count,
  };
}

function readBlockAtStep(block: CompanyBlock, slotIndex: number, stepNumber: bigint): KinematicState {
  const offset = Number(stepNumber - block.blockNumber * BigInt(COMPANY_BLOCK_STEPS) + BigInt(COMPANY_JOIN_STEPS));
  return block.states[offset * block.count + slotIndex]!;
}

export function companyMemberAtStep(
  getBlock: (blockNumber: bigint) => CompanyBlock,
  slotIndex: number,
  stepNumber: bigint,
): KinematicState {
  const blockLen = BigInt(COMPANY_BLOCK_STEPS);
  const blockNum = floorDiv(stepNumber, blockLen);
  const stepsLeft = Number((blockNum + 1n) * blockLen - stepNumber);
  const stateA = readBlockAtStep(getBlock(blockNum), slotIndex, stepNumber);
  if (stepsLeft > COMPANY_JOIN_STEPS || stateA.positionM[0] > 5e6) {
    return stateA;
  }
  const stateB = readBlockAtStep(getBlock(blockNum + 1n), slotIndex, stepNumber);
  if (stateB.positionM[0] > 5e6) {
    return stateA;
  }
  const u = 1 - stepsLeft / COMPANY_JOIN_STEPS;
  const w = easeQuintic(u);
  const dw = easeQuinticSlope(u) / (COMPANY_JOIN_STEPS * STEP_S);
  return {
    positionM: mixVec3(stateA.positionM, stateB.positionM, w),
    velocityMps: addVec3(mixVec3(stateA.velocityMps, stateB.velocityMps, w), subVec3(stateB.positionM, stateA.positionM), dw),
    accelerationMps2: mixVec3(stateA.accelerationMps2, stateB.accelerationMps2, w),
  };
}

export function companyMemberAtMoment(
  getBlock: (blockNumber: bigint) => CompanyBlock,
  slotIndex: number,
  time: Moment,
  heightAtM: (xM: number, yM: number) => number,
  onGround: boolean,
): KinematicState {
  const { stepNumber, share } = momentToCompanyStep(time);
  const s0 = companyMemberAtStep(getBlock, slotIndex, stepNumber);
  const s1 = companyMemberAtStep(getBlock, slotIndex, stepNumber + 1n);
  if (s0.positionM[0] > 5e6) return s0;
  if (s1.positionM[0] > 5e6) return s0;
  const pos = hermiteVec3(s0.positionM, s0.velocityMps, s1.positionM, s1.velocityMps, STEP_S, share);
  const vel = hermiteVelocityVec3(s0.positionM, s0.velocityMps, s1.positionM, s1.velocityMps, STEP_S, share);
  return {
    positionM: onGround ? [pos[0], pos[1], heightAtM(pos[0], pos[1])] : pos,
    velocityMps: vel,
    accelerationMps2: mixVec3(s0.accelerationMps2, s1.accelerationMps2, share),
  };
}
