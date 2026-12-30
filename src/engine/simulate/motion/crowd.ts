import { failed, succeeded, type Result } from '../../../core/result';
import { phase, rate, seconds, type Moment } from '../../../universe/time/clock';
import {
  PI,
  TAU,
  chance01,
  clamp,
  datan,
  datan2,
  dcos,
  dexp,
  dpow,
  dsin,
  frac,
  mix,
  smoothStep,
  vAdd,
  vCross,
  vDot,
  vLen,
  vScale,
  vSub,
  vUnit,
  wanderAt,
  type Vec3,
} from '../../../makers/shared/motion/det';
import { froudeGait, wingBeatHz } from '../../../makers/shared/motion/law.twin';
import { GroupDynamics, GROUP_STEP_DT, type GroupHunter, type GroupRule } from './group';
import { LateChain } from './late';
import type { MotionLevel } from './reach';
import {
  AXIS_Z,
  IDENTITY_BASIS,
  MOTION_STEP_DT,
  MOTION_STEP_HZ,
  basisApply,
  splitMixChance,
  splitMixWander,
  toU64,
  vecUnitScale,
  type MutableVec3,
} from './spring';
import { JellyDynamics, bellWallAt, type BellLawSpec } from './swim';

export type CrowdMode = 'herd' | 'school' | 'flock';

export interface HunterPath {
  readonly originM: Vec3;
  readonly velocityMps: Vec3;
  readonly startMoment: Moment;
  readonly fearRadiusM: number;
}

export interface CrowdSpec {
  readonly id: string;
  readonly mode: CrowdMode;
  readonly count: number;
  readonly centerM: Vec3;
  readonly headingRad: number;
  readonly spreadM: Vec3;
  readonly bodyLengthM: number;
  readonly bodyMassKg?: number;
  readonly wingSpanM?: number;
  readonly wingAreaM2?: number;
  readonly cruiseSpeedMps: number;
  readonly burstSpeedMps: number;
  readonly gravityMps2: number;
  readonly airDensityKgM3?: number;
  readonly seed: number;
  readonly orbitRadiusM?: number;
  readonly hunter?: HunterPath;
  readonly groundHeightM?: (xM: number, yM: number) => number;
}

export interface CrowdLevelChoice {
  readonly level: MotionLevel;
  readonly evaluatedCount: number;
  readonly stepStride: number;
  readonly harmonicCount: number;
  readonly errorM: number;
}

export interface CrowdMemberState {
  readonly index: number;
  readonly positionM: [number, number, number];
  readonly velocityMps: [number, number, number];
  readonly accelMps2?: [number, number, number];
  readonly yawRad: number;
  readonly pitchRad: number;
  readonly rollRad: number;
  readonly phase: number;
  readonly strokePower: number;
  readonly alarm: number;
  readonly sizeScale: number;
  readonly strideM: number;
  readonly weightShare: number;
}

export interface CrowdState {
  readonly id: string;
  readonly mode: CrowdMode;
  readonly moment: Moment;
  readonly level: CrowdLevelChoice;
  readonly members: readonly CrowdMemberState[];
  readonly hunterPosM?: [number, number, number];
  readonly workEvaluations: number;
}

export interface CrowdOptions {
  readonly level?: MotionLevel;
  readonly distanceM?: number;
  readonly focalPx?: number;
  readonly maxErrorPx?: number;
}

export interface BellSpec {
  readonly id: string;
  readonly originM: Vec3;
  readonly upDir: Vec3;
  readonly widthM: number;
  readonly fineness: number;
  readonly fluidDensityKgM3: number;
  readonly tentacleCount: number;
  readonly tentacleLengthM: number;
  readonly tentacleSegments: number;
  readonly seed: number;
}

export interface BellState {
  readonly id: string;
  readonly positionM: [number, number, number];
  readonly velocityMps: [number, number, number];
  readonly upDir: [number, number, number];
  readonly contraction: number;
  readonly contractionRate: number;
  readonly phase: number;
  readonly rimProfile: readonly (readonly [radiusM: number, heightM: number])[];
  readonly tentacles: readonly (readonly [number, number, number][])[];
  readonly veils?: readonly (readonly [number, number, number][])[];
  readonly workEvaluations: number;
}

export type CrowdFault = { readonly kind: 'outside-law'; readonly law: 'crowd'; readonly says: string };

export function chooseCrowdLevel(
  spec: CrowdSpec,
  distanceM: number,
  focalPx: number,
  maxErrorPx = 1.0,
): CrowdLevelChoice {
  const dist = Math.max(0.1, distanceM);
  const memberPx = (spec.bodyLengthM * focalPx) / dist;
  if (memberPx <= 1.2 * maxErrorPx) {
    const stride = clamp(Math.ceil(spec.count / Math.max(8, Math.min(spec.count, 32))), 1, Math.max(1, Math.floor(spec.count / 8)));
    return {
      level: 'mark',
      evaluatedCount: Math.ceil(spec.count / stride),
      stepStride: stride,
      harmonicCount: 1,
      errorM: 0.5 * spec.bodyLengthM,
    };
  }
  if (memberPx <= 6 * maxErrorPx) {
    const stride = spec.count > 60 ? 2 : 1;
    return {
      level: 'coarse',
      evaluatedCount: Math.ceil(spec.count / stride),
      stepStride: stride,
      harmonicCount: 2,
      errorM: 0.15 * spec.bodyLengthM,
    };
  }
  return {
    level: 'full',
    evaluatedCount: spec.count,
    stepStride: 1,
    harmonicCount: 3,
    errorM: 0,
  };
}

function resolveCrowdLevel(spec: CrowdSpec, options: CrowdOptions): CrowdLevelChoice {
  if (options.level) {
    return {
      level: options.level,
      stepStride: options.level === 'mark' ? Math.max(1, Math.floor(spec.count / Math.min(spec.count, 24))) : options.level === 'coarse' ? (spec.count > 60 ? 2 : 1) : 1,
      evaluatedCount: 0,
      harmonicCount: options.level === 'mark' ? 1 : options.level === 'coarse' ? 2 : 3,
      errorM: options.level === 'full' ? 0 : (options.level === 'coarse' ? 0.15 : 0.5) * spec.bodyLengthM,
    };
  }
  if (options.distanceM !== undefined && options.focalPx !== undefined) {
    return chooseCrowdLevel(spec, options.distanceM, options.focalPx, options.maxErrorPx);
  }
  return { level: 'full', evaluatedCount: spec.count, stepStride: 1, harmonicCount: 3, errorM: 0 };
}

function memberBaseOffset(spec: CrowdSpec, index: number): Vec3 {
  const u = chance01(spec.seed, 'motion.crowd-x', index) * 2 - 1;
  const v = chance01(spec.seed, 'motion.crowd-y', index) * 2 - 1;
  const w = spec.mode === 'herd' ? 0 : chance01(spec.seed, 'motion.crowd-z', index) * 2 - 1;
  const norm = Math.max(1, Math.hypot(u, v, w));
  const radial = Math.cbrt(chance01(spec.seed, 'motion.crowd-r', index));
  const scale = radial / norm;
  return [u * scale * spec.spreadM[0], v * scale * spec.spreadM[1], w * scale * spec.spreadM[2]];
}

// source: Ballerini et al. 2008, PNAS 105:1232 (collective response); Bainbridge 1958 (swim); Pennycuick 2008 (wingbeat); Alexander & Jayes 1983 (gait).
function evaluateMember(
  spec: CrowdSpec,
  index: number,
  t: Moment,
  harmonics: number,
  weightShare: number,
): CrowdMemberState {
  const dirX = dcos(spec.headingRad), dirY = dsin(spec.headingRad);
  const sideX = -dirY, sideY = dirX;
  const elapsedS = seconds(t);
  const offset = memberBaseOffset(spec, index);
  const ownSeed = (spec.seed ^ ((index + 1) * 7919)) >>> 0;
  const sizeScale = 0.86 + 0.28 * chance01(ownSeed, 'motion.crowd-sz', 0);

  const loopCycleS = Math.max(12, (TAU * Math.max(spec.spreadM[0], 4)) / Math.max(0.2, spec.cruiseSpeedMps));
  const swayAngle = TAU * phase(t, rate(loopCycleS));
  const groupX = spec.centerM[0] + dirX * spec.cruiseSpeedMps * elapsedS + (spec.mode === 'herd' ? 0 : sideX * 0.25 * spec.spreadM[1] * dsin(swayAngle));
  const groupY = spec.centerM[1] + dirY * spec.cruiseSpeedMps * elapsedS + (spec.mode === 'herd' ? 0 : dirX * 0.15 * spec.spreadM[1] * dcos(swayAngle));
  const groupZ = spec.centerM[2] + (spec.mode === 'herd' ? 0 : 0.12 * spec.spreadM[2] * dsin(0.7 * swayAngle));

  const wanderAmp = spec.bodyLengthM * (harmonics === 1 ? 0.35 : 0.75);
  const wx = wanderAmp * wanderAt(t, 2.4, ownSeed, 'motion.cw-x');
  const wy = wanderAmp * wanderAt(t, 2.7, ownSeed, 'motion.cw-y');
  const wz = spec.mode === 'herd' ? 0 : 0.5 * wanderAmp * wanderAt(t, 3.1, ownSeed, 'motion.cw-z');

  let posX = groupX + dirX * offset[0] + sideX * offset[1] + wx;
  let posY = groupY + dirY * offset[0] + sideY * offset[1] + wy;
  let posZ = groupZ + offset[2] + wz;

  let velX = dirX * spec.cruiseSpeedMps + (harmonics > 1 ? 0.18 * spec.cruiseSpeedMps * dcos(swayAngle + index) : 0);
  let velY = dirY * spec.cruiseSpeedMps + (harmonics > 1 ? 0.18 * spec.cruiseSpeedMps * dsin(swayAngle + index) : 0);
  let velZ = spec.mode === 'herd' ? 0 : 0.08 * spec.cruiseSpeedMps * dcos(0.7 * swayAngle + index);

  let alarm = 0;
  if (spec.hunter) {
    const hElapsedS = seconds(t - spec.hunter.startMoment);
    const hPos = vAdd(spec.hunter.originM, spec.hunter.velocityMps, hElapsedS);
    const hDir = vUnit(spec.hunter.velocityMps, [1, 0, 0]);
    const hSpeed = Math.max(0.2, vLen(spec.hunter.velocityMps));
    const rel = vSub([posX, posY, posZ], hPos);
    const along = vDot(rel, hDir);
    const lateral = vSub(rel, vScale(hDir, along));
    const latDist = vLen(lateral);
    const fearR = Math.max(0.5, spec.hunter.fearRadiusM);
    const waveLead = Math.max(0, along) / Math.max(hSpeed * 1.4, spec.burstSpeedMps);
    const wakeFactor = along < 0 ? dexp(along / (1.8 * fearR)) : dexp(-along / (1.4 * fearR));
    const radialShare = smoothStep(1.65 * fearR, 0.15 * fearR, latDist) * wakeFactor;
    alarm = clamp(radialShare * dexp(-0.25 * waveLead), 0, 1);

    if (alarm > 1e-4) {
      const outDir = latDist > 1e-4
        ? vScale(lateral, 1 / latDist)
        : vUnit(vCross(hDir, [0, 0, 1]), [0, 1, 0]);
      const pushDistM = fearR * 0.92 * alarm * (0.75 + 0.35 * (1 - clamp(latDist / fearR, 0, 1)));
      const burst = mix(spec.cruiseSpeedMps, spec.burstSpeedMps, alarm);
      posX += outDir[0] * pushDistM;
      posY += outDir[1] * pushDistM;
      if (spec.mode !== 'herd') posZ += outDir[2] * pushDistM * 0.75;
      velX = mix(velX, outDir[0] * burst + hDir[0] * 0.25 * burst * (along > 0 ? 1 : -0.6), alarm);
      velY = mix(velY, outDir[1] * burst + hDir[1] * 0.25 * burst * (along > 0 ? 1 : -0.6), alarm);
      if (spec.mode !== 'herd') velZ = mix(velZ, outDir[2] * burst * 0.65, alarm);
    }
  }

  if (spec.mode === 'herd' && spec.groundHeightM) {
    posZ = spec.groundHeightM(posX, posY);
  }

  const speed = Math.max(1e-4, Math.hypot(velX, velY, velZ));
  const yawRad = datan2(velY, velX);
  const horizSpeed = Math.max(1e-4, Math.hypot(velX, velY));
  const pitchRad = spec.mode === 'herd' ? 0 : -datan2(velZ, horizSpeed);

  let beatHz: number;
  let strideM: number;
  if (spec.mode === 'school') {
    strideM = 0.7 * spec.bodyLengthM * sizeScale;
    beatHz = speed / Math.max(0.05, strideM);
  } else if (spec.mode === 'flock') {
    const massKg = (spec.bodyMassKg ?? 0.45) * sizeScale * sizeScale * sizeScale;
    const spanM = (spec.wingSpanM ?? 2.2 * spec.bodyLengthM) * sizeScale;
    const areaM2 = (spec.wingAreaM2 ?? 0.22 * spanM * spanM) * sizeScale * sizeScale;
    beatHz = wingBeatHz(massKg, spec.gravityMps2, spanM, areaM2, spec.airDensityKgM3 ?? 1.225);
    strideM = speed / Math.max(0.2, beatHz);
  } else {
    const hipM = Math.max(0.15, 0.55 * spec.bodyLengthM * sizeScale);
    const gait = froudeGait(speed, hipM, spec.gravityMps2, 1);
    strideM = gait[1]!;
    beatHz = speed / Math.max(0.1, strideM);
  }

  const memberPhase = frac(phase(t, rate(1 / Math.max(0.1, beatHz))) + chance01(ownSeed, 'motion.crowd-ph', 1));
  const yawRateProxy = alarm * 2.4 + (harmonics > 1 ? 0.35 * dsin(swayAngle + index) : 0);
  const rollRad = spec.mode === 'herd'
    ? clamp(-datan((speed * yawRateProxy * 0.25) / Math.max(0.1, spec.gravityMps2)), -0.35, 0.35)
    : clamp(-datan((speed * yawRateProxy * 0.55) / Math.max(0.1, spec.gravityMps2)), -0.9, 0.9);
  const strokePower = clamp(0.65 + 0.8 * alarm + 0.2 * dsin(TAU * memberPhase), 0.15, 1.6);

  return {
    index,
    positionM: [posX, posY, posZ],
    velocityMps: [velX, velY, velZ],
    yawRad,
    pitchRad,
    rollRad,
    phase: memberPhase,
    strokePower,
    alarm,
    sizeScale,
    strideM,
    weightShare,
  };
}

function groupRuleFor(spec: CrowdSpec): GroupRule {
  // source: rosse_motion film/src/pairs.rs shoal & odd.rs flock (gap 3.2L, turn 2.2 rad/s for flock).
  const gapLengths = spec.mode === 'school' ? 1.15 : 3.2;
  return {
    lenM: spec.bodyLengthM,
    gapLengths,
    speedMps: Math.max(0.15, spec.cruiseSpeedMps),
    fastMps: Math.max(spec.cruiseSpeedMps * 1.6, spec.burstSpeedMps),
    turnRadPerS: spec.mode === 'school' ? 5.0 : 2.2,
    flat: clamp(spec.spreadM[2] / Math.max(spec.spreadM[1], 0.5), 0.3, 1.0),
    fearM: spec.hunter ? Math.max(0.5, spec.hunter.fearRadiusM) : 5 * spec.bodyLengthM,
  };
}

function sampleGroupToState(
  spec: CrowdSpec,
  group: GroupDynamics,
  simTimeS: number,
  moment: Moment,
  level: CrowdLevelChoice,
): CrowdState {
  const members: CrowdMemberState[] = [];
  const count = group.members.length;
  for (let i = 0; i < count; i += level.stepStride) {
    const sample = group.at(i, simTimeS);
    const ownSeed = (spec.seed ^ ((i + 1) * 7919)) >>> 0;
    const sizeScale = 0.88 + 0.24 * chance01(ownSeed, 'motion.crowd-sz', 0);
    const vx = sample.velMps[0], vy = sample.velMps[1], vz = sample.velMps[2];
    const horiz = Math.max(1e-4, Math.hypot(vx, vy));
    const speed2 = Math.max(0.02, vx * vx + vy * vy + vz * vz);
    const fwd = vecUnitScale(sample.velMps);
    const side = vecUnitScale(vCross(AXIS_Z, fwd));
    const latAcc = vDot(sample.accelMps2, side);
    const rollRad = clamp(-datan(latAcc / Math.max(0.2, spec.gravityMps2)), -0.95, 0.95);
    const turnCurv = clamp((latAcc * spec.bodyLengthM) / speed2, -1.2, 1.2);
    members.push({
      index: i,
      positionM: sample.posM,
      velocityMps: sample.velMps,
      accelMps2: sample.accelMps2,
      yawRad: datan2(vy, vx),
      pitchRad: -datan2(vz, horiz),
      rollRad: spec.mode === 'school' ? clamp(0.22 * turnCurv, -0.45, 0.45) : rollRad,
      phase: frac(sample.phase),
      strokePower: sample.kick,
      alarm: sample.alarm,
      sizeScale,
      strideM: 0.7 * spec.bodyLengthM * sizeScale,
      weightShare: level.stepStride,
    });
  }
  const hunterPosM = spec.hunter
    ? vAdd(spec.hunter.originM, spec.hunter.velocityMps, seconds(moment - spec.hunter.startMoment))
    : undefined;
  return {
    id: spec.id,
    mode: spec.mode,
    moment,
    level: { ...level, evaluatedCount: members.length },
    members,
    hunterPosM,
    workEvaluations: members.length,
  };
}

function advanceGroupTo(
  spec: CrowdSpec,
  group: GroupDynamics,
  tStartS: number,
  targetEndS: number,
): void {
  const hunterStartS = spec.hunter ? seconds(spec.hunter.startMoment) : 0;
  const localEnd = Math.max(GROUP_STEP_DT, targetEndS - tStartS);

  if (spec.orbitRadiusM && spec.orbitRadiusM > 0) {
    // source: rosse_motion film/src/odd.rs flock circular wheeling guidance.
    const rGoal = spec.orbitRadiusM;
    const cx = spec.centerM[0];
    const cy = spec.centerM[1];
    const cz = spec.centerM[2];
    const keepOrbit = (p: Vec3): MutableVec3 => [0, 0, (cz - p[2]) * 0.8];
    const wayOrbit = (p: Vec3): MutableVec3 => {
      const dx = p[0] - cx;
      const dy = p[1] - cy;
      const len = Math.max(1.0, Math.hypot(dx, dy));
      const inv = 1 / len;
      const pull = ((rGoal - len) * 0.05) * inv;
      return [-dy * inv + dx * pull, dx * inv + dy * pull, 0];
    };
    while (group.timeS() < localEnd + 1e-9) {
      const absS = tStartS + group.timeS();
      const hunters: GroupHunter[] = spec.hunter
        ? [{ posM: vAdd(spec.hunter.originM, spec.hunter.velocityMps, absS - hunterStartS), velMps: spec.hunter.velocityMps }]
        : [];
      group.step(wayOrbit, hunters, keepOrbit);
    }
    return;
  }

  const dir: MutableVec3 = [dcos(spec.headingRad), dsin(spec.headingRad), 0];
  const minZ = spec.mode === 'school' ? 0.45 : 2.0;
  const maxZ = spec.mode === 'school' ? Math.max(2.9, spec.centerM[2] + spec.spreadM[2] * 1.1) : spec.centerM[2] + spec.spreadM[2] * 1.4;
  const keepAt = (p: Vec3): MutableVec3 => [
    0,
    0,
    Math.max(minZ - p[2], 0) * 8 - Math.max(p[2] - maxZ, 0) * 6,
  ];

  while (group.timeS() < localEnd + 1e-9) {
    const absS = tStartS + group.timeS();
    const goal: MutableVec3 = [
      spec.centerM[0] + dir[0] * (spec.cruiseSpeedMps * (absS + 1.8)),
      spec.centerM[1] + dir[1] * (spec.cruiseSpeedMps * (absS + 1.8)),
      spec.centerM[2],
    ];
    const hunters: GroupHunter[] = spec.hunter
      ? [{ posM: vAdd(spec.hunter.originM, spec.hunter.velocityMps, absS - hunterStartS), velMps: spec.hunter.velocityMps }]
      : [];
    group.step(
      p => [goal[0] - p[0], goal[1] - p[1], (goal[2] - p[2]) * 0.5],
      hunters,
      keepAt,
    );
  }
}

function createGroupSimulation(spec: CrowdSpec, tStartS: number): GroupDynamics {
  const rule = groupRuleFor(spec);
  if (spec.orbitRadiusM && spec.orbitRadiusM > 0) {
    const r0 = spec.orbitRadiusM;
    const ang = spec.headingRad + (spec.cruiseSpeedMps * tStartS) / r0;
    const startCenter: MutableVec3 = [
      spec.centerM[0] + r0 * dcos(ang),
      spec.centerM[1] + r0 * dsin(ang),
      spec.centerM[2],
    ];
    const tangent: MutableVec3 = [-dsin(ang), dcos(ang), 0];
    return new GroupDynamics(rule, spec.count, startCenter, tangent, spec.seed);
  }
  const dir: MutableVec3 = [dcos(spec.headingRad), dsin(spec.headingRad), 0];
  const startCenter: MutableVec3 = [
    spec.centerM[0] + dir[0] * spec.cruiseSpeedMps * tStartS,
    spec.centerM[1] + dir[1] * spec.cruiseSpeedMps * tStartS,
    spec.centerM[2],
  ];
  return new GroupDynamics(rule, spec.count, startCenter, dir, spec.seed);
}

export function evaluateCrowdPair(
  spec: CrowdSpec,
  tNow: Moment,
  tPrev: Moment,
  options: CrowdOptions = {},
): Result<{ readonly now: CrowdState; readonly prev: CrowdState }, CrowdFault> {
  if (!(spec.count >= 1 && spec.bodyLengthM > 0 && spec.cruiseSpeedMps >= 0 && spec.gravityMps2 > 0)) {
    return failed({ kind: 'outside-law', law: 'crowd', says: 'Supply positive crowd count, body length, gravity and nonnegative speed.' });
  }
  const level = resolveCrowdLevel(spec, options);
  if (spec.mode === 'herd' || level.level === 'mark') {
    const nowRes = evaluateCrowdAt(spec, tNow, options);
    if (!nowRes.ok) return nowRes;
    const prevRes = evaluateCrowdAt(spec, tPrev, options);
    if (!prevRes.ok) return prevRes;
    return succeeded({ now: nowRes.value, prev: prevRes.value });
  }
  const nowS = seconds(tNow);
  const prevS = seconds(tPrev);
  const minS = Math.min(nowS, prevS);
  const maxS = Math.max(nowS, prevS);
  const tStartS = minS >= 0 && maxS <= 12 ? 0 : minS - 2.0;
  const group = createGroupSimulation(spec, tStartS);
  advanceGroupTo(spec, group, tStartS, minS);
  const stateMin = sampleGroupToState(spec, group, minS - tStartS, minS === prevS ? tPrev : tNow, level);
  advanceGroupTo(spec, group, tStartS, maxS);
  const stateMax = sampleGroupToState(spec, group, maxS - tStartS, maxS === nowS ? tNow : tPrev, level);
  return succeeded(nowS >= prevS ? { now: stateMax, prev: stateMin } : { now: stateMin, prev: stateMax });
}

export function evaluateCrowdAt(
  spec: CrowdSpec,
  t: Moment,
  options: CrowdOptions = {},
): Result<CrowdState, CrowdFault> {
  if (!(spec.count >= 1 && spec.bodyLengthM > 0 && spec.cruiseSpeedMps >= 0 && spec.gravityMps2 > 0)) {
    return failed({ kind: 'outside-law', law: 'crowd', says: 'Supply positive crowd count, body length, gravity and nonnegative speed.' });
  }
  const level = resolveCrowdLevel(spec, options);
  if ((spec.mode === 'school' || spec.mode === 'flock') && level.level !== 'mark') {
    const elapsedS = seconds(t);
    const tStartS = elapsedS >= 0 && elapsedS <= 12 ? 0 : elapsedS - 2.0;
    const group = createGroupSimulation(spec, tStartS);
    advanceGroupTo(spec, group, tStartS, elapsedS);
    return succeeded(sampleGroupToState(spec, group, elapsedS - tStartS, t, level));
  }

  const members: CrowdMemberState[] = [];
  for (let i = 0; i < spec.count; i += level.stepStride) {
    members.push(evaluateMember(spec, i, t, level.harmonicCount, level.stepStride));
  }
  const hunterPosM = spec.hunter
    ? vAdd(spec.hunter.originM, spec.hunter.velocityMps, seconds(t - spec.hunter.startMoment))
    : undefined;

  return succeeded({
    id: spec.id,
    mode: spec.mode,
    moment: t,
    level: { ...level, evaluatedCount: members.length },
    members,
    hunterPosM,
    workEvaluations: members.length,
  });
}

// source: rosse_motion film/src/pairs.rs bell — hemispherical rest umbrella carried by bellWallAt(u, c, dc) deformation delta.
function bellRimProfile(law: BellLawSpec, c: number, dc: number): [number, number][] {
  const restHeightM = 0.74 * law.fine * law.wideM;
  const profile: [number, number][] = [];
  let prevZ = 1e6;
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    const s = u * 0.5 * PI;
    const zRest = -restHeightM * (1 - dpow(Math.max(dcos(s), 0), 0.9));
    const [, z0] = bellWallAt(law, u, 0, 0);
    const [rRaw, z1] = bellWallAt(law, u, c, dc);
    const r = Math.max(0.002 * law.wideM, rRaw);
    const zTarget = zRest + (z1 - z0);
    const z = i === 0 ? zTarget : Math.min(zTarget, prevZ - 0.0015 * restHeightM);
    prevZ = z;
    profile.push([r, z]);
  }
  return profile;
}

function buildBellStateFromJelly(
  spec: BellSpec,
  law: BellLawSpec,
  jelly: JellyDynamics,
  veils: readonly LateChain[],
  simTimeS: number,
  originShiftM: Vec3,
): BellState {
  const pose = jelly.at(simTimeS);
  const s = clamp(simTimeS * MOTION_STEP_HZ - (jelly.tick - 1), 0, 1);
  const posM = vAdd(pose.posM, originShiftM);
  const tentacles = jelly.threads.map(th => th.chain.at(s).map(pt => vAdd(pt, originShiftM)));
  const veilPaths = veils.map(v => v.at(s).map(pt => vAdd(pt, originShiftM)));
  return {
    id: spec.id,
    positionM: posM,
    velocityMps: pose.velMps,
    upDir: [pose.axes[2][0], pose.axes[2][1], pose.axes[2][2]],
    contraction: pose.contraction,
    contractionRate: pose.contractionRate,
    phase: frac(jelly.phase),
    rimProfile: bellRimProfile(law, pose.contraction, pose.contractionRate),
    tentacles,
    veils: veilPaths,
    workEvaluations: 1 + spec.tentacleCount * spec.tentacleSegments + 4 * 14,
  };
}

function createBellSimulator(spec: BellSpec, flowMps: Vec3): {
  readonly law: BellLawSpec;
  readonly jelly: JellyDynamics;
  readonly veils: LateChain[];
  readonly stepTo: (targetS: number) => void;
} {
  const law: BellLawSpec = {
    wideM: spec.widthM,
    fine: spec.fineness,
    densityKgM3: spec.fluidDensityKgM3,
    seed: toU64(spec.seed),
  };
  const longWidths = spec.tentacleLengthM / Math.max(spec.widthM, 0.05);
  const jelly = new JellyDynamics(law, [0, 0, 0], spec.upDir, spec.tentacleCount, longWidths, spec.tentacleSegments);
  const veils: LateChain[] = [];
  for (let i = 0; i < 4; i++) {
    const lenM = 1.25 * spec.widthM * (0.8 + 0.4 * splitMixChance(toU64(spec.seed) ^ 3n, BigInt(i)));
    const c = LateChain.thread(lenM, 14, 0.06, 7.0);
    c.lay([0, 0, -0.26 * spec.fineness * spec.widthM], IDENTITY_BASIS);
    veils.push(c);
  }
  const ambientFlow = (p: Vec3, timeS: number): MutableVec3 => [
    flowMps[0] + 0.012 + 0.006 * splitMixWander(timeS * 0.2 + p[2], 3n),
    flowMps[1] + 0.004,
    flowMps[2],
  ];
  const stepTo = (targetS: number) => {
    while (jelly.tick * MOTION_STEP_DT < targetS - 1e-9) {
      const tt = jelly.tick * MOTION_STEP_DT;
      jelly.step(ambientFlow);
      const q = jelly.at(jelly.tick * MOTION_STEP_DT);
      for (let i = 0; i < veils.length; i++) {
        const c = veils[i]!;
        const a = (TAU * (i + 0.2)) / 4;
        const hold = vAdd(q.posM, basisApply(q.axes, [0.04 * dcos(a), 0.04 * dsin(a), -0.26 * law.fine * law.wideM * (1 + 0.18 * q.contraction)]));
        const rv = vScale(vSub(hold, c.positionsM[0]!), MOTION_STEP_HZ);
        const ca = dcos(a);
        const sa = dsin(a);
        c.step(hold, rv, q.axes, 9.81, x => {
          const base = ambientFlow(x, tt);
          return [
            base[0] + ca * 0.01 + 0.03 * splitMixWander(x[2] * 5 - tt * 0.3, BigInt(i)),
            base[1] + sa * 0.01 + 0.03 * splitMixWander(x[2] * 5 - tt * 0.3, BigInt(9 + i)),
            base[2],
          ];
        });
      }
    }
  };
  return { law, jelly, veils, stepTo };
}

const BELL_WARM_S = 2.0;

function warmBellSimulator(spec: BellSpec, flowMps: Vec3) {
  const sim = createBellSimulator(spec, flowMps);
  sim.stepTo(BELL_WARM_S);
  const anchorPos = sim.jelly.at(BELL_WARM_S).posM;
  const originShift: MutableVec3 = [
    spec.originM[0] - anchorPos[0],
    spec.originM[1] - anchorPos[1],
    spec.originM[2] - anchorPos[2],
  ];
  return { sim, originShift };
}

// source: Gemmell et al. 2013, PNAS 110:17904 (bell contraction + passive vortex-ring refill thrust); rosse_motion swim.rs Jelly.
export function evaluateBellPair(
  spec: BellSpec,
  tNow: Moment,
  tPrev: Moment,
  flowMps: Vec3 = [0, 0, 0],
): Result<{ readonly now: BellState; readonly prev: BellState }, CrowdFault> {
  if (!(spec.widthM > 0 && spec.fineness > 0 && spec.fluidDensityKgM3 > 0 && spec.tentacleSegments >= 2)) {
    return failed({ kind: 'outside-law', law: 'crowd', says: 'Supply positive bell width, fineness, fluid density and tentacle segments.' });
  }
  const nowS = seconds(tNow);
  const prevS = seconds(tPrev);
  const minS = Math.min(nowS, prevS);
  const maxS = Math.max(nowS, prevS);
  const baseS = minS >= 0 && maxS <= 15 ? 0 : minS;
  const { sim, originShift } = warmBellSimulator(spec, flowMps);
  const minSim = BELL_WARM_S + Math.max(0, minS - baseS);
  const maxSim = BELL_WARM_S + Math.max(0, maxS - baseS);
  sim.stepTo(minSim + MOTION_STEP_DT);
  const stMin = buildBellStateFromJelly(spec, sim.law, sim.jelly, sim.veils, minSim, originShift);
  sim.stepTo(maxSim + MOTION_STEP_DT);
  const stMax = buildBellStateFromJelly(spec, sim.law, sim.jelly, sim.veils, maxSim, originShift);
  return succeeded(nowS >= prevS ? { now: stMax, prev: stMin } : { now: stMin, prev: stMax });
}

export function evaluateBellAt(
  spec: BellSpec,
  t: Moment,
  flowMps: Vec3 = [0, 0, 0],
): Result<BellState, CrowdFault> {
  if (!(spec.widthM > 0 && spec.fineness > 0 && spec.fluidDensityKgM3 > 0 && spec.tentacleSegments >= 2)) {
    return failed({ kind: 'outside-law', law: 'crowd', says: 'Supply positive bell width, fineness, fluid density and tentacle segments.' });
  }
  const elapsedS = seconds(t);
  const simOffsetS = elapsedS >= 0 && elapsedS <= 15 ? elapsedS : frac(elapsedS / 12) * 12;
  const { sim, originShift } = warmBellSimulator(spec, flowMps);
  const targetSim = BELL_WARM_S + simOffsetS;
  sim.stepTo(targetSim + MOTION_STEP_DT);
  return succeeded(buildBellStateFromJelly(spec, sim.law, sim.jelly, sim.veils, targetSim, originShift));
}
