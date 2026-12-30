// source: linear Airy wave theory dispersion omega^2 = g*k*tanh(k*h); legacy reef-life/surge.ts
import type { Metres, MetresPerSecond, MetresPerSecond2, Radians, Seconds, UnitInterval } from '../../../core/units';
import { type Vector3, noise } from '../flora/growth/kit';
import type { Bend } from './shapes';

export interface SwellSpec {
  readonly heightM: Metres;
  readonly periodS: Seconds;
  readonly headingRad: Radians;
  readonly bedDepthM: Metres;
  readonly driftMS?: readonly [number, number];
  readonly gravityMS2?: MetresPerSecond2;
}

const EARTH_GRAVITY_MS2: MetresPerSecond2 = 9.81;

// source: Newton-Raphson solution of linear dispersion relation g*k*tanh(k*h) = (2*pi/T)^2
export function waveNumber(periodS: Seconds, bedDepthM: Metres, gravityMS2: MetresPerSecond2 = EARTH_GRAVITY_MS2): number {
  const safePeriodS = Math.max(0.5, periodS);
  const safeDepthM = Math.max(0.1, bedDepthM);
  const safeGravity = Math.max(0.05, gravityMS2);
  const omegaSq = (2 * Math.PI / safePeriodS) ** 2;
  let k = omegaSq / safeGravity / Math.sqrt(Math.max(1e-6, Math.tanh(omegaSq * safeDepthM / safeGravity)));
  for (let i = 0; i < 12; i++) {
    const th = Math.tanh(k * safeDepthM);
    const residual = safeGravity * k * th - omegaSq;
    const deriv = safeGravity * th + safeGravity * k * safeDepthM * (1 - th * th);
    k -= residual / Math.max(deriv, 1e-12);
  }
  return Math.max(1e-6, k);
}

// source: Airy wave orbital peak horizontal velocity u = (pi*H/T) * cosh(k*(z+h)) / sinh(k*h)
export function orbitalSpeedMS(swell: SwellSpec, elevationFromSurfaceM: Metres): MetresPerSecond {
  if (!(swell.heightM > 0) || !(swell.periodS > 0) || !(swell.bedDepthM > 0)) return 0;
  const k = waveNumber(swell.periodS, swell.bedDepthM, swell.gravityMS2);
  const kh = Math.min(k * swell.bedDepthM, 40);
  const kz = Math.min(k * Math.max(0, elevationFromSurfaceM + swell.bedDepthM), 40);
  return Math.PI * swell.heightM / swell.periodS * Math.cosh(kz) / Math.max(1e-9, Math.sinh(kh));
}

const WAVE_TRAINS: readonly [ampShare: number, periodRatio: number, angleOffsetRad: number, phaseOffsetRad: number][] = [
  [0.80, 1.0, 0.0, 0.0],
  [0.38, 0.73, 0.35, 2.1],
  [0.26, 1.31, -0.5, 4.4],
];

export function waveShiftM(
  swell: SwellSpec,
  xM: Metres,
  yM: Metres,
  elevationFromSurfaceM: Metres,
  timeS: Seconds,
): [Metres, Metres] {
  if (!(swell.heightM > 0) || !(swell.periodS > 0) || !(swell.bedDepthM > 0)) return [0, 0];
  let dx = 0;
  let dy = 0;
  const gravity = swell.gravityMS2 ?? EARTH_GRAVITY_MS2;
  for (const [ampShare, periodRatio, angleOffsetRad, phaseOffsetRad] of WAVE_TRAINS) {
    const trainPeriodS = swell.periodS * periodRatio;
    const k = waveNumber(trainPeriodS, swell.bedDepthM, gravity);
    const omega = 2 * Math.PI / trainPeriodS;
    const cosDir = Math.cos(swell.headingRad + angleOffsetRad);
    const sinDir = Math.sin(swell.headingRad + angleOffsetRad);
    const kh = Math.min(k * swell.bedDepthM, 40);
    const kz = Math.min(k * Math.max(0, elevationFromSurfaceM + swell.bedDepthM), 40);
    const ampM = ampShare * swell.heightM / 2 * Math.cosh(kz) / Math.max(1e-9, Math.sinh(kh));
    const dispM = ampM * Math.sin(k * (xM * cosDir + yM * sinDir) - omega * timeS + phaseOffsetRad);
    dx += dispM * cosDir;
    dy += dispM * sinDir;
  }
  return [dx, dy];
}

export function swayBend(
  swell: SwellSpec | null,
  anchorM: Vector3,
  tallM: Metres,
  limpness: UnitInterval,
  timeS: Seconds,
): Bend {
  if (!swell) return p => p;
  const safeTallM = Math.max(0.02, tallM);
  const drift = swell.driftMS ?? [0, 0];
  return p => {
    const u = Math.max(0, p[2] / safeTallM);
    const lagS = 0.25 * u;
    const [dx, dy] = waveShiftM(swell, anchorM[0], anchorM[1], anchorM[2] + p[2], timeS - lagS);
    const maxSwingM = Math.max(1e-6, limpness * safeTallM);
    const distM = Math.hypot(dx, dy) + 1e-9;
    const clampedM = maxSwingM * Math.tanh(distM / maxSwingM);
    const bendFactor = Math.min(1, u) ** 1.5;
    const offsetX = (dx / distM * clampedM + maxSwingM * Math.tanh(1.6 * drift[0])) * bendFactor;
    const offsetY = (dy / distM * clampedM + maxSwingM * Math.tanh(1.6 * drift[1])) * bendFactor;
    const sag = p[2] > 0 ? 1 - 0.45 * Math.min(1, (offsetX * offsetX + offsetY * offsetY) / (p[2] * p[2] + 1e-9)) : 1;
    return [p[0] + offsetX, p[1] + offsetY, p[2] * sag];
  };
}

export const gustFactor = (xM: Metres, yM: Metres): UnitInterval => 0.5 + 0.5 * noise(xM, yM, 0, 5);
