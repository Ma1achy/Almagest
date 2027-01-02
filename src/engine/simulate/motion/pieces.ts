import { failed, succeeded, type Result } from '../../../core/result';
import { seconds, steps, type Moment } from '../../../universe/time/clock';
import {
  chance01,
  clamp,
  dexp,
  qAxisAngle,
  qMul,
  vAdd,
  vCross,
  vDot,
  vLen,
  vScale,
  vSub,
  vUnit,
  type Quat,
  type Vec3,
} from '../../../makers/shared/motion/det';
import { fallingLeafAt } from '../../../makers/shared/motion/leaf';
import type { EnvironmentSpec } from '../../../makers/shared/motion/record';
import type { WindField } from '../../../makers/shared/motion/wind';
import { basisLook, basisToQuat } from './spring';

export type PieceKind = 'stone' | 'thrown' | 'leaf';
export type PieceMotionPhase = 'waiting' | 'airborne' | 'rolling' | 'resting';

export interface FallingPieceSpec {
  readonly id: string;
  readonly kind: PieceKind;
  readonly originM: Vec3;
  readonly velocity0Mps: Vec3;
  readonly releaseMoment: Moment;
  readonly radiusM: number;
  readonly massKg?: number;
  readonly restitution: number;
  readonly friction: number;
  readonly terminalSpeedMps?: number;
  readonly arealMassKgM2?: number;
  readonly slopeOriginM?: Vec3;
  readonly slopeNormal?: Vec3;
  readonly seed: number;
}

export interface PieceContactEvent {
  readonly pieceId: string;
  readonly moment: Moment;
  readonly positionM: [number, number, number];
  readonly impactSpeedMps: number;
  readonly normal: [number, number, number];
  readonly radiusM: number;
}

export interface PieceState {
  readonly id: string;
  readonly positionM: [number, number, number];
  readonly velocityMps: [number, number, number];
  readonly rotation: [number, number, number, number];
  readonly angularVelocityRadPerS: [number, number, number];
  readonly radiusM: number;
  readonly phase: PieceMotionPhase;
  readonly bounceCount: number;
  readonly workSteps: number;
}

export interface RockFallConfig {
  readonly id: string;
  readonly count: number;
  readonly ridgeOriginM: Vec3;
  readonly ridgeSpanM: Vec3;
  readonly slopeNormal: Vec3;
  readonly slopeOriginM: Vec3;
  readonly releaseMoment: Moment;
  readonly releaseSpreadS: number;
  readonly radiusRangeM: readonly [number, number];
  readonly restitution: number;
  readonly friction: number;
  readonly seed: number;
}

export type PieceFault = { readonly kind: 'outside-law'; readonly law: 'falling-piece'; readonly says: string };

const MAX_BOUNCES = 40;
const STOP_BOUNCE_MPS = 0.12;

function planeHeightAlongNormal(pointM: Vec3, slopeOriginM: Vec3, normal: Vec3, radiusM: number): number {
  return vDot(vSub(pointM, slopeOriginM), normal) - radiusM;
}

// source: src/makers/life/fauna/motion/rust/src/movement/loose.rs stone & thrown laws.
function solveStoneMotion(
  spec: FallingPieceSpec,
  gravityMps2: number,
  elapsedS: number,
  collectContacts: boolean,
): { state: PieceState; contacts: PieceContactEvent[] } {
  const n = vUnit(spec.slopeNormal ?? [0, 0, 1], [0, 0, 1]);
  const slopeOrigin = spec.slopeOriginM ?? [spec.originM[0], spec.originM[1], 0];
  const r = Math.max(1e-3, spec.radiusM);
  const g = Math.max(0.05, gravityMps2);
  const keep = clamp(spec.restitution, 0, 0.92);
  const grip = Math.max(0.05, spec.friction);
  const gn = Math.max(0.05 * g, g * n[2]);
  const gVec: Vec3 = [0, 0, -g];
  const gt = vSub(gVec, vScale(n, vDot(gVec, n)));
  const contacts: PieceContactEvent[] = [];

  if (elapsedS <= 0) {
    return {
      state: {
        id: spec.id,
        positionM: [spec.originM[0], spec.originM[1], spec.originM[2]],
        velocityMps: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        angularVelocityRadPerS: [0, 0, 0],
        radiusM: r,
        phase: 'waiting',
        bounceCount: 0,
        workSteps: 1,
      },
      contacts,
    };
  }

  let vn = vDot(spec.velocity0Mps, n);
  let vt: [number, number, number] = vSub(spec.velocity0Mps, vScale(n, vn));
  let pos: [number, number, number] = [spec.originM[0], spec.originM[1], spec.originM[2]];
  let remainingS = elapsedS;
  let elapsedCursorS = 0;
  let spin: Quat = [0, 0, 0, 1];
  let heightAbovePlane = Math.max(0, planeHeightAlongNormal(pos, slopeOrigin, n, r));
  let bounces = 0;
  let workSteps = 0;

  const rollQuat = (durS: number, velT: Vec3): Quat => {
    const speed = vLen(velT);
    if (speed < 1e-7 || durS <= 0) return [0, 0, 0, 1];
    return qAxisAngle(vUnit(vCross(n, velT), [1, 0, 0]), (speed / r) * durS);
  };

  for (let b = 0; b < MAX_BOUNCES; b++) {
    workSteps++;
    const airS = (vn + Math.sqrt(Math.max(0, vn * vn + 2 * gn * heightAbovePlane))) / gn;
    if (remainingS < airS) {
      const pNow = vAdd(
        vAdd(vAdd(pos, vt, remainingS), gt, 0.5 * remainingS * remainingS),
        n,
        vn * remainingS - 0.5 * gn * remainingS * remainingS,
      );
      const vNow = vAdd(vAdd(vt, gt, remainingS), n, vn - gn * remainingS);
      const rotNow = qMul(rollQuat(remainingS, vt), spin);
      const speedT = vLen(vt);
      const omega = speedT > 1e-7 ? vScale(vUnit(vCross(n, vt), [1, 0, 0]), speedT / r) : ([0, 0, 0] as [number, number, number]);
      return {
        state: {
          id: spec.id,
          positionM: pNow,
          velocityMps: vNow,
          rotation: rotNow,
          angularVelocityRadPerS: omega,
          radiusM: r,
          phase: 'airborne',
          bounceCount: bounces,
          workSteps,
        },
        contacts,
      };
    }

    pos = vAdd(
      vAdd(vAdd(pos, vt, airS), gt, 0.5 * airS * airS),
      n,
      vn * airS - 0.5 * gn * airS * airS,
    );
    heightAbovePlane = 0;
    spin = qMul(rollQuat(airS, vt), spin);
    remainingS -= airS;
    elapsedCursorS += airS;
    bounces++;

    const hitSpeed = Math.max(0, gn * airS - vn);
    if (collectContacts && hitSpeed > 0.25) {
      contacts.push({
        pieceId: spec.id,
        moment: spec.releaseMoment + steps(elapsedCursorS),
        positionM: [pos[0], pos[1], pos[2]],
        impactSpeedMps: hitSpeed,
        normal: [n[0], n[1], n[2]],
        radiusM: r,
      });
    }
    vn = hitSpeed * keep;
    vt = vAdd(vt, gt, airS);
    const speedT = vLen(vt);
    if (speedT > 1e-9) {
      const reduced = Math.max(0.72 * speedT, speedT - 0.35 * hitSpeed * (1 + keep));
      vt = vScale(vt, reduced / speedT);
    }
    if (vn < STOP_BOUNCE_MPS) break;
  }

  workSteps++;
  const speedT = vLen(vt);
  if (speedT < 1e-7) {
    return {
      state: {
        id: spec.id,
        positionM: pos,
        velocityMps: [0, 0, 0],
        rotation: [spin[0], spin[1], spin[2], spin[3]],
        angularVelocityRadPerS: [0, 0, 0],
        radiusM: r,
        phase: 'resting',
        bounceCount: bounces,
        workSteps,
      },
      contacts,
    };
  }
  const dirT = vScale(vt, 1 / speedT);
  const decel = Math.max(0.05 * g, grip * gn - vDot(gt, dirT));
  const stopS = speedT / decel;
  const s = Math.min(remainingS, stopS);
  const distM = speedT * s - 0.5 * decel * s * s;
  const curSpeed = Math.max(0, speedT - decel * s);
  const finalPos = vAdd(pos, dirT, distM);
  const axis = vUnit(vCross(n, dirT), [1, 0, 0]);
  const finalRot = qMul(qAxisAngle(axis, distM / r), spin);
  return {
    state: {
      id: spec.id,
      positionM: finalPos,
      velocityMps: curSpeed > 0 ? vScale(dirT, curSpeed) : [0, 0, 0],
      rotation: finalRot,
      angularVelocityRadPerS: curSpeed > 0 ? vScale(axis, curSpeed / r) : [0, 0, 0],
      radiusM: r,
      phase: remainingS >= stopS ? 'resting' : 'rolling',
      bounceCount: bounces,
      workSteps,
    },
    contacts,
  };
}

export function evaluatePieceAt(
  spec: FallingPieceSpec,
  env: EnvironmentSpec,
  wind: WindField,
  t: Moment,
): Result<PieceState, PieceFault> {
  if (!(spec.radiusM > 0 && Number.isFinite(spec.radiusM))) {
    return failed({ kind: 'outside-law', law: 'falling-piece', says: 'Supply a positive piece radius in metres.' });
  }
  const elapsedS = seconds(t - spec.releaseMoment);
  if (spec.kind === 'stone') {
    return succeeded(solveStoneMotion(spec, env.gravityMps2, elapsedS, false).state);
  }
  if (spec.kind === 'thrown') {
    if (elapsedS <= 0) {
      return succeeded({
        id: spec.id,
        positionM: [spec.originM[0], spec.originM[1], spec.originM[2]],
        velocityMps: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        angularVelocityRadPerS: [0, 0, 0],
        radiusM: spec.radiusM,
        phase: 'waiting',
        bounceCount: 0,
        workSteps: 1,
      });
    }
    const g = Math.max(0.05, env.gravityMps2);
    const fall = Math.max(0.2, spec.terminalSpeedMps ?? 18);
    const tau = fall / g;
    const decay = dexp(-elapsedS / tau);
    const endVel: Vec3 = [wind.meanMps[0], wind.meanMps[1], wind.meanMps[2] - fall];
    const dv = vSub(spec.velocity0Mps, endVel);
    const pos = vAdd(vAdd(spec.originM, endVel, elapsedS), dv, tau * (1 - decay));
    const vel = vAdd(endVel, dv, decay);
    const spinAxis = vUnit([chance01(spec.seed, 'motion.piece-ax', 0) - 0.5, chance01(spec.seed, 'motion.piece-ax', 1) - 0.5, 0.4], [0, 1, 0]);
    const spinRate = 2.5 * (0.4 + chance01(spec.seed, 'motion.piece-sp', 2));
    return succeeded({
      id: spec.id,
      positionM: pos,
      velocityMps: vel,
      rotation: qAxisAngle(spinAxis, spinRate * elapsedS),
      angularVelocityRadPerS: vScale(spinAxis, spinRate),
      radiusM: spec.radiusM,
      phase: 'airborne',
      bounceCount: 0,
      workSteps: 1,
    });
  }

  const leaf = {
    lengthM: 2 * spec.radiusM,
    arealMassKgM2: Math.max(0.01, spec.arealMassKgM2 ?? 0.085),
    seed: spec.seed,
  };
  const now = fallingLeafAt(leaf, spec.originM, spec.releaseMoment, t, wind, env);
  const dtS = 0.01;
  const prev = fallingLeafAt(leaf, spec.originM, spec.releaseMoment, t - steps(dtS), wind, env);
  const vel: [number, number, number] = elapsedS <= 0 || now.landed
    ? [0, 0, 0]
    : [(now.posM[0] - prev.posM[0]) / dtS, (now.posM[1] - prev.posM[1]) / dtS, (now.posM[2] - prev.posM[2]) / dtS];
  return succeeded({
    id: spec.id,
    positionM: now.posM,
    velocityMps: vel,
    rotation: basisToQuat(basisLook(now.forward, now.up)),
    angularVelocityRadPerS: [0, 0, 0],
    radiusM: spec.radiusM,
    phase: elapsedS <= 0 ? 'waiting' : now.landed ? 'resting' : 'airborne',
    bounceCount: now.landed ? 1 : 0,
    workSteps: now.landed ? 36 : 1,
  });
}

export function pieceContactEvents(
  spec: FallingPieceSpec,
  env: EnvironmentSpec,
  t: Moment,
): Result<readonly PieceContactEvent[], PieceFault> {
  if (!(spec.radiusM > 0 && Number.isFinite(spec.radiusM))) {
    return failed({ kind: 'outside-law', law: 'falling-piece', says: 'Supply a positive piece radius in metres.' });
  }
  if (spec.kind !== 'stone') return succeeded([]);
  const elapsedS = Math.max(0, seconds(t - spec.releaseMoment));
  return succeeded(solveStoneMotion(spec, env.gravityMps2, elapsedS, true).contacts);
}

export function rockFallSpecs(config: RockFallConfig): Result<readonly FallingPieceSpec[], PieceFault> {
  if (!(config.count >= 1 && config.radiusRangeM[0] > 0 && config.radiusRangeM[1] >= config.radiusRangeM[0])) {
    return failed({ kind: 'outside-law', law: 'falling-piece', says: 'Supply positive rock count and valid radius range.' });
  }
  const n = vUnit(config.slopeNormal, [0, 0, 1]);
  const downhill = vUnit(vSub([0, 0, -1], vScale(n, -n[2])), [1, 0, 0]);
  const across = vUnit(vCross(n, downhill), [0, 1, 0]);
  const out: FallingPieceSpec[] = [];
  for (let i = 0; i < config.count; i++) {
    const rShare = chance01(config.seed, 'motion.rock-r', i);
    const radiusM = config.radiusRangeM[0] + (config.radiusRangeM[1] - config.radiusRangeM[0]) * rShare * rShare;
    const ox = (chance01(config.seed, 'motion.rock-x', i) - 0.5) * config.ridgeSpanM[0];
    const oy = (chance01(config.seed, 'motion.rock-y', i) - 0.5) * config.ridgeSpanM[1];
    const oz = chance01(config.seed, 'motion.rock-z', i) * config.ridgeSpanM[2];
    const originM: [number, number, number] = [
      config.ridgeOriginM[0] + ox,
      config.ridgeOriginM[1] + oy,
      config.ridgeOriginM[2] + oz,
    ];
    const kick = 1.2 + 3.2 * chance01(config.seed, 'motion.rock-v', i);
    const side = (chance01(config.seed, 'motion.rock-s', i) - 0.5) * 1.4;
    const loft = 0.6 + 1.6 * chance01(config.seed, 'motion.rock-u', i);
    const velocity0Mps = vAdd(vAdd(vScale(downhill, kick), across, side), n, loft);
    const delayS = config.releaseSpreadS * chance01(config.seed, 'motion.rock-t', i);
    out.push({
      id: `${config.id}:${i}`,
      kind: 'stone',
      originM,
      velocity0Mps,
      releaseMoment: config.releaseMoment + steps(delayS),
      radiusM,
      restitution: clamp(config.restitution * (0.85 + 0.3 * chance01(config.seed, 'motion.rock-e', i)), 0.05, 0.85),
      friction: clamp(config.friction * (0.85 + 0.3 * chance01(config.seed, 'motion.rock-f', i)), 0.15, 1.2),
      slopeOriginM: config.slopeOriginM,
      slopeNormal: n,
      seed: (config.seed ^ ((i + 1) * 2654435761)) >>> 0,
    });
  }
  return succeeded(out);
}
