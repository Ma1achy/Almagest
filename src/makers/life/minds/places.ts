import { cos, sin } from '../../../core/math/det';
import { TAU_RAD, dotVec3, turnFlatVec3, wanderWave, type Vec3M } from './math';

// source: golden-ratio phyllotaxis angle 2*pi * (sqrt(5) - 1)/2 (OLD-exact-minds places.rs)
const GOLDEN_CONJUGATE = 0.6180339887498949;

export function seatOnGroundM(slotIndex: number, spacingM: number, groupYawRad = 0): Vec3M {
  const radiusM = 0.66 * spacingM * Math.sqrt(slotIndex + 0.5);
  const frac = ((slotIndex + 0.5) * GOLDEN_CONJUGATE) % 1;
  const angleRad = TAU_RAD * frac;
  const local: Vec3M = [1.25 * radiusM * cos(angleRad), 0.85 * radiusM * sin(angleRad), 0];
  return groupYawRad === 0 ? local : turnFlatVec3(local, groupYawRad);
}

export function errandWaveM(seatM: Vec3M, spacingM: number, timeS: number, seed: number): Vec3M {
  const safeGap = Math.max(0.5, spacingM);
  const phase = (axis: Vec3M, salt: number) =>
    wanderWave(timeS * 0.25 + dotVec3(axis, seatM) * (0.22 / safeGap), (seed ^ salt) >>> 0);
  return [
    phase([1.0, 0.6, 0.3], 11),
    phase([-0.7, 1.0, 0.2], 12),
    0.5 * phase([0.5, -0.8, 0.6], 13),
  ];
}
