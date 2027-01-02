import { broken, succeeded, type Fault, type Result } from '../../../core/result';
import { words, type Moment } from '../../../universe/time/clock';
import { chance01, clamp, dcos, dpow, dsin, ease5, mix, smoothStep, type Vec3 } from '../../../makers/shared/motion/det';
import { gaitForSpeed, type GaitState } from '../../../makers/shared/motion/gait';
import { stancePush } from '../../../makers/shared/motion/law.twin';
import type { CompiledBody, CompiledLeg } from '../../../makers/shared/motion/record';
import { footSpeedMps } from '../../../makers/shared/motion/stride-table';
import { evaluateWayAtStride, type MotionWay, type WaySample } from '../../../makers/shared/motion/way';

export type Ground<E extends Fault> = (xM: number, yM: number) => Result<number, E>;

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

export interface Stepping<E extends Fault> {
  way: MotionWay;
  body: CompiledBody;
  ground: Ground<E>;
  gravityMps2: number;
  seed: number;
  moment: Moment;
}

function middleOfStance<E extends Fault>({ way, body, gravityMps2, moment }: Stepping<E>, legIndex: number, stepNumber: bigint): WaySample {
  let anchor = evaluateWayAtStride(way, body, gravityMps2, stepNumber, 0.5, moment);
  for (let round = 0; round < 2; round++) {
    const gait = gaitForSpeed(body, footSpeedMps(body, anchor.speedMps, anchor.yawRateRadPerS), gravityMps2);
    anchor = evaluateWayAtStride(way, body, gravityMps2, stepNumber, gait.legLags[legIndex]! + 0.5 * gait.duty, moment);
  }
  return anchor;
}

function footholdForStep<E extends Fault>(stepping: Stepping<E>, legIndex: number, stepNumber: bigint): Result<[number, number, number], E> {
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
  let chosen: [number, number, number] | undefined;

  for (let n = 0; n < 9; n++) {
    const dxGrid = (n % 3) - 1;
    const dyGrid = Math.floor(n / 3) - 1;
    const qx = baseX + (cy * dxGrid - sy * dyGrid) * searchStep;
    const qy = baseY + (sy * dxGrid + cy * dyGrid) * searchStep;
    const centre = ground(qx, qy);
    if (!centre.ok) return centre;
    let roughness = 0;
    const around = [[qx + halfSole, qy], [qx - halfSole, qy], [qx, qy + halfSole], [qx, qy - halfSole]] as const;
    for (const [x, y] of around) {
      const side = ground(x, y);
      if (!side.ok) return side;
      roughness += Math.abs(side.value - centre.value);
    }
    const cost = roughness + 0.08 * body.hipHeightM * (Math.abs(dxGrid) + Math.abs(dyGrid));
    if (cost < bestCost) {
      bestCost = cost;
      chosen = [qx, qy, centre.value + leg.soleRadiusM];
    }
  }

  return succeeded(chosen ?? broken('a finite ground sample gives a foothold candidate'));
}

export const contactShare = (sample: WaySample): number =>
  sample.touchdownElapsedS === null ? 1 : smoothStep(-0.15, 0.25, sample.touchdownElapsedS);

function landingPad<E extends Fault>({ body, ground }: Stepping<E>, sample: WaySample, legIndex: number): Result<FootContactState, E> {
  const leg = body.legs[legIndex]!, cy = dcos(sample.yawRad), sy = dsin(sample.yawRad);
  const xM = sample.posM[0] + cy * leg.restFootM[0] - sy * leg.restFootM[1];
  const yM = sample.posM[1] + sy * leg.restFootM[0] + cy * leg.restFootM[1];
  const foot = ground(xM, yM);
  if (!foot.ok) return foot;
  const root = ground(...sample.posM);
  if (!root.ok) return root;
  const onGroundM = foot.value + leg.soleRadiusM;
  const hangingM = root.value + sample.altitudeOffsetM + leg.restFootM[2];
  const share = contactShare(sample);
  const zM = Math.max(onGroundM, mix(hangingM, onGroundM, share));
  const at: [number, number, number] = [xM, yM, zM];
  return succeeded({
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
  });
}

const swingArch = (u: number): number => {
  const s = dpow(u, 0.88), rise = s * (1 - s);
  return 16 * rise * rise;
};

const LIFT_SAMPLES = 8;

function liftOver<E extends Fault>(ground: Ground<E>, leg: CompiledLeg, from: Vec3, to: Vec3, usualLiftM: number): Result<number, E> {
  let liftM = usualLiftM;
  for (let k = 1; k < LIFT_SAMPLES; k++) {
    const u = k / LIFT_SAMPLES, e = ease5(u);
    const under = ground(mix(from[0], to[0], e), mix(from[1], to[1], e));
    if (!under.ok) return under;
    const sinkM = under.value + leg.soleRadiusM - mix(from[2], to[2], e);
    if (sinkM > 0) liftM = Math.max(liftM, (sinkM + 0.3 * usualLiftM) / swingArch(u));
  }
  return succeeded(liftM);
}

export function footAt<E extends Fault>(stepping: Stepping<E>, sample: WaySample, gait: GaitState, legIndex: number): Result<FootContactState, E> {
  const { body, ground } = stepping, leg = body.legs[legIndex]!;
  if (leg.chain.lander) return landingPad(stepping, sample, legIndex);

  const shifted = sample.stride.phase - gait.legLags[legIndex]!;
  const carry = Math.floor(shifted), u = shifted - carry;
  const stepNumber = sample.stride.stepBase + BigInt(carry);
  const planted = footholdForStep(stepping, legIndex, stepNumber);
  if (!planted.ok) return planted;
  const from = planted.value;
  const common = { legIndex, chainId: leg.chain.id, stepNumber, footholdFromM: from };

  if (u < gait.duty) {
    const stanceShare = u / gait.duty;
    return succeeded({
      ...common,
      down: true,
      phaseInState: stanceShare,
      loadShare: mix(stancePush(stanceShare, gait.runShare), smoothStep(0, 0.15, stanceShare) * smoothStep(0, 0.15, 1 - stanceShare), gait.standingShare),
      worldPosM: from,
      footholdToM: from,
      supportZM: from[2] - leg.soleRadiusM,
    });
  }

  const next = footholdForStep(stepping, legIndex, stepNumber + 1n);
  if (!next.ok) return next;
  const to = next.value;
  const swingShare = clamp((u - gait.duty) / (1 - gait.duty), 0, 1), e = ease5(swingShare);
  const chordZM = mix(from[2], to[2], e);
  const lift = liftOver(ground, leg, from, to, body.hipHeightM * mix(0.09, 0.16, gait.runShare));
  if (!lift.ok) return lift;
  return succeeded({
    ...common,
    down: false,
    phaseInState: swingShare,
    loadShare: 0,
    worldPosM: [mix(from[0], to[0], e), mix(from[1], to[1], e), chordZM + lift.value * swingArch(swingShare)],
    footholdToM: to,
    supportZM: chordZM - leg.soleRadiusM,
  });
}
