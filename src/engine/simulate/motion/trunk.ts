import { succeeded, type Fault, type Result } from '../../../core/result';
import { TAU, clamp, datan, dcos, dsin, mix, qEulerZyx, qMul, qTurn, smoothStep, vAdd, vLen, vSub, vUnit, type Vec3 } from '../../../makers/shared/motion/det';
import { comSwayAtPhase, gaitForSpeed, type GaitState } from '../../../makers/shared/motion/gait';
import type { CompiledBody, CompiledLeg, WheelChainRecord } from '../../../makers/shared/motion/record';
import { footSpeedMps } from '../../../makers/shared/motion/stride-table';
import { rolledTurns, type WaySample } from '../../../makers/shared/motion/way';
import { contactShare, footAt, type FootContactState, type Ground, type Stepping } from './footholds';
import { clampRotationToLimits, longestReachM } from './limbs/ik';

export interface WheelContactState {
  chainId: string;
  worldContactM: [number, number, number];
  spinAngleRad: number;
  steerAngleRad: number;
}

export interface TrunkPlacement {
  worldPosM: [number, number, number];
  worldRot: [number, number, number, number];
  slopePitchRad: number;
  slopeRollRad: number;
  crouchM: number;
  gait: GaitState;
  feet: readonly FootContactState[];
  wheels: readonly WheelContactState[];
}

function maxReachWithinLimits(body: CompiledBody, leg: CompiledLeg): number {
  const [, knee, ankle, foot] = leg.jointIndices;
  if (leg.jointIndices.length === 3) return longestReachM(body, knee!, ankle!, leg.chain.poleDir);
  if (leg.jointIndices.length === 4) return longestReachM(body, knee!, ankle!, leg.chain.poleDir) + vLen(body.joints[foot!]!.record.restOffsetM);
  return 0.96 * leg.totalReachM;
}

function wheelsAt<E extends Fault>(sample: WaySample, body: CompiledBody, ground: Ground<E>): Result<WheelContactState[], E> {
  const cy = dcos(sample.yawRad), sy = dsin(sample.yawRad);
  const contact: WheelContactState[] = [];
  for (const wheel of body.record.chains.filter((c): c is WheelChainRecord => c.role === 'wheel')) {
    const axle = body.joints[body.indexById.get(wheel.axleJoint)!]!.restWorldM;
    const xM = sample.posM[0] + cy * axle[0] - sy * axle[1], yM = sample.posM[1] + sy * axle[0] + cy * axle[1];
    const under = ground(xM, yM);
    if (!under.ok) return under;
    contact.push({
      chainId: wheel.id,
      worldContactM: [xM, yM, under.value],
      spinAngleRad: TAU * rolledTurns(sample.travelled, TAU * wheel.radiusM),
      steerAngleRad: wheel.steerJoint
        ? clamp((sample.yawRateRadPerS * Math.max(0.4, body.trunkHalfLengthM * 2)) / Math.max(0.5, sample.speedMps), -0.55, 0.55)
        : 0,
    });
  }
  return succeeded(contact);
}

interface Lie { heightM: number; pitchRad: number; rollRad: number }

function lieOver(points: readonly Vec3[], sample: WaySample, stiffnessM2: number): Lie {
  const cy = dcos(sample.yawRad), sy = dsin(sample.yawRad), count = points.length;
  let sumX = 0, sumY = 0, sumZ = 0;
  const local = points.map(p => {
    const dx = p[0] - sample.posM[0], dy = p[1] - sample.posM[1];
    const x = cy * dx + sy * dy, y = -sy * dx + cy * dy;
    sumX += x; sumY += y; sumZ += p[2];
    return [x, y, p[2]] as const;
  });
  const midX = sumX / count, midY = sumY / count, midZ = sumZ / count;
  let xx = stiffnessM2, xy = 0, yy = stiffnessM2, xz = 0, yz = 0;
  for (const [x, y, z] of local) {
    const a = x - midX, b = y - midY, c = z - midZ;
    xx += a * a; xy += a * b; yy += b * b; xz += a * c; yz += b * c;
  }
  const determinant = xx * yy - xy * xy;
  const alongX = (xz * yy - yz * xy) / determinant, alongY = (yz * xx - xz * xy) / determinant;
  return { heightM: midZ - alongX * midX - alongY * midY, pitchRad: -datan(alongX), rollRad: datan(alongY) };
}

const REACH_ROUNDS = 16, FULL_SHARE = 0.985;

function withinReach(
  body: CompiledBody,
  feet: readonly FootContactState[],
  trunkPosM: [number, number, number],
  worldRot: readonly [number, number, number, number],
): [number, number, number] {
  const rootRestM = body.joints[0]!.restWorldM;
  const hips = feet.map(f => {
    const leg = body.legs[f.legIndex]!;
    const { limb } = leg;
    return { fromRootM: qTurn(vAdd(vSub(leg.restHipM, rootRestM), limb?.soleM ?? [0, 0, 0]), worldRot), reachM: limb ? FULL_SHARE * limb.mostM : 0.975 * maxReachWithinLimits(body, leg), footM: f.worldPosM };
  });
  let at = trunkPosM;
  for (let round = 0; round < REACH_ROUNDS; round++) {
    for (const { fromRootM, reachM, footM } of hips) {
      const toFoot = vSub(footM, vAdd(at, fromRootM));
      at = vAdd(at, vUnit(toFoot), Math.max(0, vLen(toFoot) - reachM));
    }
  }
  return at;
}

export function placeTrunk<E extends Fault>(stepping: Stepping<E>, sample: WaySample, wholeBody: boolean): Result<TrunkPlacement, E> {
  const { body, ground, gravityMps2 } = stepping;
  const gait = gaitForSpeed(body, footSpeedMps(body, sample.speedMps, sample.yawRateRadPerS), gravityMps2);
  const feet: FootContactState[] = [];
  if (wholeBody) for (let i = 0; i < body.legs.length; i++) {
    const touch = footAt(stepping, sample, gait, i);
    if (!touch.ok) return touch;
    feet.push(touch.value);
  }
  const wheelContacts = wholeBody ? wheelsAt(sample, body, ground) : succeeded([]);
  if (!wheelContacts.ok) return wheelContacts;
  const wheels = wheelContacts.value;
  const under = ground(...sample.posM);
  if (!under.ok) return under;
  const groundZM = under.value, rootRestZM = body.joints[0]!.restWorldM[2];
  const yawRot = qEulerZyx(sample.yawRad, 0, 0);

  if (body.record.grounded) {
    return succeeded({
      worldPosM: [sample.posM[0], sample.posM[1], groundZM + rootRestZM + sample.altitudeOffsetM],
      worldRot: yawRot,
      slopePitchRad: 0,
      slopeRollRad: 0,
      crouchM: 0,
      gait,
      feet,
      wheels,
    });
  }

  const bearing = contactShare(sample);
  const lie = feet.length
    ? lieOver(feet.map(f => [f.worldPosM[0], f.worldPosM[1], f.supportZM]), sample, 0.2 * body.hipHeightM * body.hipHeightM)
    : wheels.length ? lieOver(wheels.map(w => w.worldContactM), sample, 1e-6) : { heightM: groundZM, pitchRad: 0, rollRad: 0 };
  const slopePitchRad = lie.pitchRad * bearing, slopeRollRad = lie.rollRad * bearing;

  const onWheels = body.record.chains.some(c => c.role === 'wheel');
  const bankRollRad = onWheels ? 0 : -datan((sample.speedMps * sample.yawRateRadPerS) / gravityMps2) * 0.65;
  const sway = comSwayAtPhase(body, gait, sample.stride.phase, gravityMps2);

  let supX = 0, supY = 0, supW = 0;
  for (const f of feet) {
    const w = body.legs[f.legIndex]!.weightShare * f.loadShare;
    supX += w * (f.worldPosM[0] - sample.posM[0]);
    supY += w * (f.worldPosM[1] - sample.posM[1]);
    supW += w;
  }
  const slow = 1 - smoothStep(0, 0.5 * Math.sqrt(gravityMps2 * body.hipHeightM), sample.speedMps);
  const overFeet = supW > 0 ? (0.55 * slow * smoothStep(0, 0.25, supW)) / supW : 0;
  const mostLeanM = 0.15 * body.hipHeightM, wantedLean = vLen([overFeet * supX, overFeet * supY, 0]) / mostLeanM;
  const lean = overFeet / Math.sqrt(1 + wantedLean * wantedLean);

  const foldsM = Math.min(...body.legs.map(({ limb, restHipM, restFootM }) => limb ? 0.5 * Math.max(0, vLen(vSub(vAdd(restHipM, limb.soleM), restFootM)) - limb.leastM) : Infinity));
  const crouchWalkM = !body.legs.length ? 0 : Math.min(foldsM, body.hipHeightM * (0.025 + 0.035 * gait.runShare + 0.25 * sample.crouchShare + 0.14 * sample.grazeShare));
  const rootTilt = clampRotationToLimits(
    qEulerZyx(0, slopePitchRad + sway.tiltRad[1] + 0.22 * sample.grazeShare, slopeRollRad + bankRollRad + sway.tiltRad[0]),
    body.joints[0]!.record.limitsRad,
  );
  const worldRot = qMul(yawRot, rootTilt);
  const cy = dcos(sample.yawRad), sy = dsin(sample.yawRad);
  const wantedZM = mix(groundZM, lie.heightM, bearing) + rootRestZM + sample.altitudeOffsetM + sway.offsetM[2] - crouchWalkM;
  const worldPosM = withinReach(body, feet, [
    sample.posM[0] + cy * sway.offsetM[0] - sy * sway.offsetM[1] + lean * supX,
    sample.posM[1] + sy * sway.offsetM[0] + cy * sway.offsetM[1] + lean * supY,
    wantedZM,
  ], worldRot);

  return succeeded({ worldPosM, worldRot, slopePitchRad, slopeRollRad, crouchM: crouchWalkM + wantedZM - worldPosM[2], gait, feet, wheels });
}
