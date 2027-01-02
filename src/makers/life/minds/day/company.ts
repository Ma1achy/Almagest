import { SECOND, type Moment } from '../../../../universe/time/clock';
import { floorDiv } from './grid';
import {
  addVec3,
  easeQuintic,
  easeQuinticSlope,
  hermiteVec3,
  hermiteVelocityVec3,
  hypot2,
  hypot3,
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
}

export interface CompanyScript {
  readonly count: number;
  readonly law: CompanyLaw;
  readonly seed: number;
  plainAtStep(slotIndex: number, stepNumber: bigint): CompanyPlainTarget | undefined;
  threatsAtStep(stepNumber: bigint): readonly CompanyThreat[];
  slopePushAtM(xM: number, yM: number): Vec3M;
  heightAtM(xM: number, yM: number): number;
}

export interface CompanyBlock {
  readonly blockNumber: bigint;
  readonly count: number;
  readonly states: Float64Array;
  readonly stepsComputed: number;
}

// source: C1 compactly supported quartic kernel (1 - x^2)^2 -> 0 smoothly at x = 1 (OLD-exact-minds company.rs::near)
function nearKernel(ratio: number): number {
  if (ratio >= 1) return 0;
  const k = 1 - ratio * ratio;
  return k * k;
}

// source: OURS, a member's place, pace and push lie in one row of numbers, for a herd is stepped thirty times a second and its steps are kept
const ROW = 9, VELOCITY = 3, PUSH = 6, AWAY_M = 5e6;

function standAway(states: Float64Array, at: number, slotIndex: number): void {
  states.fill(0, at, at + ROW);
  states[at] = 1e7 + 1e4 * slotIndex;
  states[at + 1] = 1e7;
}

function standAt(states: Float64Array, at: number, { positionM, velocityMps }: CompanyPlainTarget): void {
  for (let k = 0; k < 3; k++) {
    states[at + k] = positionM[k]!;
    states[at + VELOCITY + k] = velocityMps[k]!;
    states[at + PUSH + k] = 0;
  }
}

export const stepMomentOf = (stepNumber: bigint): Moment => floorDiv(stepNumber * SECOND, BigInt(COMPANY_HZ));

export function momentToCompanyStep(time: Moment): { stepNumber: bigint; share: number } {
  const scaled = time * BigInt(COMPANY_HZ);
  const stepNumber = floorDiv(scaled, SECOND);
  const rem = scaled - stepNumber * SECOND;
  return { stepNumber, share: Number(rem) / Number(SECOND) };
}

function pushMember(
  law: CompanyLaw,
  me: number,
  current: Float64Array,
  target: CompanyPlainTarget,
  whim: Vec3M,
  threats: readonly CompanyThreat[],
  slopePush: Vec3M,
  push: Float64Array,
): number {
  const x = current[me]!, y = current[me + 1]!, z = current[me + 2]!, u = current[me + 3]!, v = current[me + 4]!, up = current[me + 5]!;
  let repelX = 0, repelY = 0, repelZ = 0, alignX = 0, alignY = 0, alignZ = 0, weightSum = 0;
  const neighborRange = 2.6 * law.spacingM;
  const rangeSq = neighborRange * neighborRange;

  for (let other = 0; other < current.length; other += ROW) {
    if (other === me || current[other]! > AWAY_M) continue;
    const dx = x - current[other]!, dy = y - current[other + 1]!, dz = z - current[other + 2]!, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= rangeSq) continue;
    const d = Math.sqrt(d2);
    const w = nearKernel(d / neighborRange);
    alignX += (current[other + 3]! - u) * w;
    alignY += (current[other + 4]! - v) * w;
    alignZ += (current[other + 5]! - up) * w;
    weightSum += w;
    const closeWeight = nearKernel(d / (1.15 * law.spacingM));
    const softened = Math.sqrt(d2 + 0.04 * law.spacingM * law.spacingM);
    const apart = closeWeight / Math.max(1e-6, softened);
    repelX += dx * apart;
    repelY += dy * apart;
    repelZ += dz * apart;
  }

  let alarm = 0, fleeX = 0, fleeY = 0, fleeZ = 0;
  for (const { positionM, fearRadiusM } of threats) {
    const dx = x - positionM[0], dy = y - positionM[1], dz = z - positionM[2], dist = hypot2(dx, dy);
    const strength = nearKernel(Math.min(1, dist / Math.max(1, fearRadiusM)));
    if (strength <= 0) continue;
    const away = strength / (dist + 0.1 * fearRadiusM);
    fleeX += dx * away;
    fleeY += dy * away;
    fleeZ += dz * away;
    if (strength > alarm) alarm = strength;
  }

  const pull = law.pullRadPerS, pulled = pull * pull, eased = 2 * pull, aligned = law.alignPerS / (1 + weightSum), fled = 2.2 * law.topSpeedMps;
  const along = (k: number, repel: number, align: number, flee: number) => (target.positionM[k]! - current[me + k]!) * pulled + (target.velocityMps[k]! - current[me + VELOCITY + k]!) * eased
    + repel * law.repelMps2 + align * aligned + whim[k]! * law.whimMps2 + (flee * fled + slopePush[k]!);
  const ax = along(0, repelX, alignX, fleeX), ay = along(1, repelY, alignY, fleeY), az = law.onGround ? 0 : along(2, repelZ, alignZ, fleeZ);
  const maxAcc = mixScalar(3.0 + 2.0 * law.cruiseSpeedMps, 1.6 * law.topSpeedMps, alarm);
  const accLen = hypot3(ax, ay, az);
  const smoothScale = maxAcc / Math.sqrt(maxAcc * maxAcc + accLen * accLen);
  push[0] = ax * smoothScale;
  push[1] = ay * smoothScale;
  push[2] = az * smoothScale;
  return alarm;
}

interface CompanyStep { readonly step: bigint; readonly current: Float64Array; readonly next: Float64Array; readonly threats: readonly CompanyThreat[]; readonly push: Float64Array }

function stepMember(script: CompanyScript, i: number, { step, current, next, threats, push }: CompanyStep): void {
  const { law } = script, me = i * ROW, target = script.plainAtStep(i, step + 1n);
  if (!target) { standAway(next, me, i); return; }
  if (current[me]! > AWAY_M) { standAt(next, me, target); return; }

  const wrappedTimeS = Number(step & 0xffffffn) / COMPANY_HZ, plainSpeed = lengthVec3(target.velocityMps);
  const moveActivation = smoothStep(0.35, 1.0, plainSpeed);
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
  const slopePush = law.onGround ? scaleVec3(script.slopePushAtM(current[me]!, current[me + 1]!), 0.25) : ZERO_VEC3;
  const alarm = pushMember(law, me, current, target, whim, threats, slopePush, push), lag = STEP_S / (law.muscleLagS + STEP_S);
  for (let k = 0; k < 3; k++) {
    const before = current[me + PUSH + k]!, lagged = before + (push[k]! - before) * lag;
    next[me + PUSH + k] = lagged;
    next[me + VELOCITY + k] = current[me + VELOCITY + k]! + lagged * STEP_S;
  }

  const speedCap = Math.max(1.15 * plainSpeed, mixScalar(1.6 * Math.max(law.cruiseSpeedMps, plainSpeed), law.topSpeedMps, alarm));
  const curSpeed = hypot3(next[me + 3]!, next[me + 4]!, next[me + 5]!);
  const softKnee = 0.85 * speedCap;
  if (curSpeed > softKnee && speedCap > softKnee) {
    const capped = softKnee + (speedCap - softKnee) * tanhDet((curSpeed - softKnee) / (speedCap - softKnee)), slowed = capped / curSpeed;
    for (let k = VELOCITY; k < PUSH; k++) next[me + k] = next[me + k]! * slowed;
  }
  for (let k = 0; k < 3; k++) next[me + k] = current[me + k]! + 0.5 * (current[me + VELOCITY + k]! + next[me + VELOCITY + k]!) * STEP_S;
  if (law.onGround) {
    next[me + 2] = script.heightAtM(next[me]!, next[me + 1]!);
    next[me + 5] = 0;
  }
}

export function buildCompanyBlock(script: CompanyScript, blockNumber: bigint): CompanyBlock {
  const { count } = script, wide = count * ROW;
  const startStep = blockNumber * BigInt(COMPANY_BLOCK_STEPS) - BigInt(COMPANY_LEAD_STEPS);
  const leadSteps = COMPANY_LEAD_STEPS - COMPANY_JOIN_STEPS, steps = COMPANY_LEAD_STEPS + COMPANY_BLOCK_STEPS + 1;

  let current = new Float64Array(wide), next = new Float64Array(wide);
  for (let i = 0; i < count; i++) {
    const plain = script.plainAtStep(i, startStep);
    if (plain) standAt(current, i * ROW, plain); else standAway(current, i * ROW, i);
  }

  const states = new Float64Array((steps - leadSteps + 1) * wide), push = new Float64Array(3);
  for (let n = 0; n <= steps; n++) {
    if (n >= leadSteps) states.set(current, (n - leadSteps) * wide);
    if (n === steps) break;
    const step = startStep + BigInt(n), now = { step, current, next, threats: script.threatsAtStep(step), push };
    for (let i = 0; i < count; i++) stepMember(script, i, now);
    [current, next] = [next, current];
  }
  return { blockNumber, count, states, stepsComputed: steps * count };
}

function readBlockAtStep(block: CompanyBlock, slotIndex: number, stepNumber: bigint): KinematicState {
  const offset = Number(stepNumber - block.blockNumber * BigInt(COMPANY_BLOCK_STEPS) + BigInt(COMPANY_JOIN_STEPS));
  const at = (offset * block.count + slotIndex) * ROW, { states } = block;
  return {
    positionM: [states[at]!, states[at + 1]!, states[at + 2]!],
    velocityMps: [states[at + 3]!, states[at + 4]!, states[at + 5]!],
    accelerationMps2: [states[at + 6]!, states[at + 7]!, states[at + 8]!],
  };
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
  if (stepsLeft > COMPANY_JOIN_STEPS || stateA.positionM[0] > AWAY_M) {
    return stateA;
  }
  const stateB = readBlockAtStep(getBlock(blockNum + 1n), slotIndex, stepNumber);
  if (stateB.positionM[0] > AWAY_M) {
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
  if (s0.positionM[0] > AWAY_M) return s0;
  if (s1.positionM[0] > AWAY_M) return s0;
  const pos = hermiteVec3(s0.positionM, s0.velocityMps, s1.positionM, s1.velocityMps, STEP_S, share);
  const vel = hermiteVelocityVec3(s0.positionM, s0.velocityMps, s1.positionM, s1.velocityMps, STEP_S, share);
  return {
    positionM: onGround ? [pos[0], pos[1], heightAtM(pos[0], pos[1])] : pos,
    velocityMps: vel,
    accelerationMps2: mixVec3(s0.accelerationMps2, s1.accelerationMps2, share),
  };
}
