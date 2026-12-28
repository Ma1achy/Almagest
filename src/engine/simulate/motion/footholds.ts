import { words, type Moment } from '../../../universe/time/clock';
import { chance01, clamp, dcos, dpow, dsin, ease5, mix, smoothStep, type Vec3 } from '../../../makers/shared/motion/det';
import { gaitForSpeed, type GaitState } from '../../../makers/shared/motion/gait';
import { stancePush } from '../../../makers/shared/motion/law.twin';
import type { CompiledBody, CompiledLeg } from '../../../makers/shared/motion/record';
import { footSpeedMps } from '../../../makers/shared/motion/stride-table';
import { evaluateWayAtStride, type MotionWay, type WaySample } from '../../../makers/shared/motion/way';

export type Ground = (xM: number, yM: number) => number;

export interface FootContactState {
  legIndex: number;
  chainId: string;
  stepNumber: bigint;
  down: boolean;
  phaseInState: number;
  loadShare: number;
  worldPosM: [number, number, number];
  footholdFromM: [number, number, number];
  footholdToM: [number, number, number];
  supportZM: number;
}

export interface Stepping {
  way: MotionWay;
  body: CompiledBody;
  ground: Ground;
  gravityMps2: number;
  seed: number;
  moment: Moment;
}

function middleOfStance({ way, body, gravityMps2, moment }: Stepping, legIndex: number, stepNumber: bigint): WaySample {
  let anchor = evaluateWayAtStride(way, body, gravityMps2, stepNumber, 0.5, moment);
  for (let round = 0; round < 2; round++) {
    const gait = gaitForSpeed(body, footSpeedMps(body, anchor.speedMps, anchor.yawRateRadPerS), gravityMps2);
    anchor = evaluateWayAtStride(way, body, gravityMps2, stepNumber, gait.legLags[legIndex]! + 0.5 * gait.duty, moment);
  }
  return anchor;
}

export function footholdForStep(stepping: Stepping, legIndex: number, stepNumber: bigint): [number, number, number] {
  const { body, ground, seed } = stepping, leg = body.legs[legIndex]!;
  const anchor = middleOfStance(stepping, legIndex, stepNumber);

  const cy = dcos(anchor.yawRad), sy = dsin(anchor.yawRad);
  const localX = leg.restFootM[0];
  const localY = leg.restFootM[1];
  const [wLo, wHi] = words(stepNumber);
  const jitterScale = 0.025 * body.hipHeightM;
  const jx = jitterScale * (chance01(seed ^ (legIndex * 911), 'motion.foot-jx', wLo, wHi) - 0.5);
  const jy = jitterScale * 0.7 * (chance01(seed ^ (legIndex * 911), 'motion.foot-jy', wLo, wHi) - 0.5);

  const baseX = anchor.posM[0] + cy * (localX + jx) - sy * (localY + jy);
  const baseY = anchor.posM[1] + sy * (localX + jx) + cy * (localY + jy);

  // source: src/makers/life/fauna/rust/src/go/rig.rs: of nine places round the foothold the one with the most level ground.
  const halfSole = Math.max(0.02, 0.5 * leg.printLengthM);
  const searchStep = 0.07 * body.hipHeightM;
  let bestCost = Infinity;
  let chosenX = baseX, chosenY = baseY;

  for (let n = 0; n < 9; n++) {
    const dxGrid = (n % 3) - 1;
    const dyGrid = Math.floor(n / 3) - 1;
    const qx = baseX + (cy * dxGrid - sy * dyGrid) * searchStep;
    const qy = baseY + (sy * dxGrid + cy * dyGrid) * searchStep;
    const zc = ground(qx, qy);
    const roughness =
      Math.abs(ground(qx + halfSole, qy) - zc) +
      Math.abs(ground(qx - halfSole, qy) - zc) +
      Math.abs(ground(qx, qy + halfSole) - zc) +
      Math.abs(ground(qx, qy - halfSole) - zc);
    const cost = roughness + 0.08 * body.hipHeightM * (Math.abs(dxGrid) + Math.abs(dyGrid));
    if (cost < bestCost) {
      bestCost = cost;
      chosenX = qx;
      chosenY = qy;
    }
  }

  const zGround = ground(chosenX, chosenY);
  return [chosenX, chosenY, zGround + leg.soleRadiusM];
}

export const contactShare = (sample: WaySample): number =>
  sample.touchdownElapsedS === null ? 1 : smoothStep(-0.15, 0.25, sample.touchdownElapsedS);

function landingPad({ body, ground }: Stepping, sample: WaySample, legIndex: number): FootContactState {
  const leg = body.legs[legIndex]!, cy = dcos(sample.yawRad), sy = dsin(sample.yawRad);
  const xM = sample.posM[0] + cy * leg.restFootM[0] - sy * leg.restFootM[1];
  const yM = sample.posM[1] + sy * leg.restFootM[0] + cy * leg.restFootM[1];
  const onGroundM = ground(xM, yM) + leg.soleRadiusM;
  const hangingM = ground(sample.posM[0], sample.posM[1]) + sample.altitudeOffsetM + leg.restFootM[2];
  const share = contactShare(sample);
  const zM = Math.max(onGroundM, mix(hangingM, onGroundM, share));
  const at: [number, number, number] = [xM, yM, zM];
  return {
    legIndex,
    chainId: leg.chain.id,
    stepNumber: 0n,
    down: zM === onGroundM,
    phaseInState: share,
    loadShare: share,
    worldPosM: at,
    footholdFromM: at,
    footholdToM: at,
    supportZM: zM - leg.soleRadiusM,
  };
}

const swingArch = (u: number): number => {
  const s = dpow(u, 0.88), rise = s * (1 - s);
  return 16 * rise * rise;
};

const LIFT_SAMPLES = 8;

function liftOver(ground: Ground, leg: CompiledLeg, from: Vec3, to: Vec3, usualLiftM: number): number {
  let liftM = usualLiftM;
  for (let k = 1; k < LIFT_SAMPLES; k++) {
    const u = k / LIFT_SAMPLES, e = ease5(u);
    const sinkM = ground(mix(from[0], to[0], e), mix(from[1], to[1], e)) + leg.soleRadiusM - mix(from[2], to[2], e);
    if (sinkM > 0) liftM = Math.max(liftM, (sinkM + 0.3 * usualLiftM) / swingArch(u));
  }
  return liftM;
}

export function footAt(stepping: Stepping, sample: WaySample, gait: GaitState, legIndex: number): FootContactState {
  const { body, ground } = stepping, leg = body.legs[legIndex]!;
  if (leg.chain.lander) return landingPad(stepping, sample, legIndex);

  const shifted = sample.stride.phase - gait.legLags[legIndex]!;
  const carry = Math.floor(shifted), u = shifted - carry;
  const stepNumber = sample.stride.stepBase + BigInt(carry);
  const from = footholdForStep(stepping, legIndex, stepNumber);
  const common = { legIndex, chainId: leg.chain.id, stepNumber, footholdFromM: from };

  if (u < gait.duty) {
    const stanceShare = u / gait.duty;
    return {
      ...common,
      down: true,
      phaseInState: stanceShare,
      loadShare: mix(stancePush(stanceShare, gait.runShare), smoothStep(0, 0.15, stanceShare) * smoothStep(0, 0.15, 1 - stanceShare), gait.standingShare),
      worldPosM: from,
      footholdToM: from,
      supportZM: from[2] - leg.soleRadiusM,
    };
  }

  const to = footholdForStep(stepping, legIndex, stepNumber + 1n);
  const swingShare = clamp((u - gait.duty) / (1 - gait.duty), 0, 1), e = ease5(swingShare);
  const chordZM = mix(from[2], to[2], e);
  const liftM = liftOver(ground, leg, from, to, body.hipHeightM * mix(0.09, 0.16, gait.runShare));
  return {
    ...common,
    down: false,
    phaseInState: swingShare,
    loadShare: 0,
    worldPosM: [mix(from[0], to[0], e), mix(from[1], to[1], e), chordZM + liftM * swingArch(swingShare)],
    footholdToM: to,
    supportZM: chordZM - leg.soleRadiusM,
  };
}
