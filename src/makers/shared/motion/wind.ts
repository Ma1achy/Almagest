import { phase, rate, seconds, type Moment, type Rate } from '../../../universe/time/clock';
import { TAU, chance01, clamp, dcos, dexp, dlog, dpow, dsin, dtanh, smoothStep, vLen, wanderAt, type Vec3 } from './det';
import { oscillatorResponse, vogelWindPush } from './law.twin';

export interface WindWave {
  waveVecRadPerM: [number, number];
  omegaRadPerS: number;
  turnRate: Rate;
  amplitudeMps: [number, number];
  phase0Rad: number;
}

export interface WindField {
  meanMps: [number, number, number];
  speedMps: number;
  yawRad: number;
  roughness: number;
  canopyHeightM: number;
  seed: number;
  waves: readonly WindWave[];
}

// source: Kaimal et al. 1972, Q. J. R. Meteorol. Soc. 98:563; Raupach, Finnigan & Brunet 1996, Boundary-Layer Meteorol. 78:351.
export function makeWindField(o: {
  speedMps: number;
  yawRad?: number;
  roughness?: number;
  canopyHeightM?: number;
  seed?: number;
}): WindField {
  const speedMps = Math.max(0, o.speedMps);
  const yawRad = o.yawRad ?? 0;
  const roughness = clamp(o.roughness ?? 0.25, 0.02, 0.8);
  const canopyHeightM = Math.max(0.2, o.canopyHeightM ?? 2.0);
  const seed = o.seed ?? 1;
  const dx = dcos(yawRad), dy = dsin(yawRad);
  const sx = -dy, sy = dx;

  const waveCount = 20;
  const uc = Math.max(speedMps, 0.3);
  const topLengthM = 400;
  const lowLengthM = Math.max(1.2, 2.2 * canopyHeightM);
  const rawWaves: { kx: number; ky: number; w: number; ax: number; ay: number; ph: number }[] = [];
  let energySum = 0;

  for (let i = 0; i < waveCount; i++) {
    const u = (i + 0.15 + 0.7 * chance01(seed, 'motion.wind-u', i)) / waveCount;
    const wavelengthM = topLengthM * dpow(lowLengthM / topLengthM, u);
    const q = 10 / wavelengthM;
    let energy = q / dpow(1 + 33 * q, 5 / 3);
    const octavesOff = dlog(wavelengthM / (4 * Math.max(0.1, canopyHeightM))) / 0.6;
    energy += 0.03 * dexp(-octavesOff * octavesOff);
    const amp = Math.sqrt(energy);
    energySum += 0.5 * amp * amp;

    const skew = 0.55 * (2 * chance01(seed, 'motion.wind-skew', i) - 1) * (1 + 0.5 * u);
    const dirX = dx * dcos(skew) - dy * dsin(skew);
    const dirY = dx * dsin(skew) + dy * dcos(skew);
    const kMag = TAU / wavelengthM;
    const eddyBeat = 0.1 * kMag * uc * (2 * chance01(seed, 'motion.wind-beat', i) - 1);
    const w = Math.max(1e-3, kMag * uc * 1.25 + eddyBeat);
    const sideShare = 0.45 * (2 * chance01(seed, 'motion.wind-side', i) - 1);
    rawWaves.push({
      kx: dirX * kMag,
      ky: dirY * kMag,
      w,
      ax: (dx + sx * sideShare) * amp,
      ay: (dy + sy * sideShare) * amp,
      ph: TAU * chance01(seed, 'motion.wind-phase', i),
    });
  }

  const norm = speedMps > 0 ? (roughness * speedMps) / Math.sqrt(Math.max(energySum, 1e-9)) : 0;
  const waves: WindWave[] = rawWaves.map(rw => ({
    waveVecRadPerM: [rw.kx, rw.ky],
    omegaRadPerS: rw.w,
    turnRate: rate(TAU / rw.w),
    amplitudeMps: [rw.ax * norm, rw.ay * norm],
    phase0Rad: rw.ph,
  }));

  return {
    meanMps: [dx * speedMps, dy * speedMps, 0],
    speedMps,
    yawRad,
    roughness,
    canopyHeightM,
    seed,
    waves,
  };
}

// source: logarithmic boundary-layer wind profile z0 = 0.05 m normalized to 10 m.
function heightShearFactor(zM: number): number {
  return clamp(dlog(Math.max(zM, 0.05) / 0.05) / dlog(10 / 0.05), 0.05, 1.6);
}

export function windVelocityAt(wind: WindField, posM: Vec3, heightM: number, t: Moment): [number, number, number] {
  let vx = wind.meanMps[0], vy = wind.meanMps[1];
  for (const w of wind.waves) {
    const timeAngle = TAU * phase(t, w.turnRate);
    const arg = w.waveVecRadPerM[0] * posM[0] + w.waveVecRadPerM[1] * posM[1] - timeAngle + w.phase0Rad;
    const c = dcos(arg);
    vx += w.amplitudeMps[0] * c;
    vy += w.amplitudeMps[1] * c;
  }
  const shear = heightShearFactor(heightM);
  return [vx * shear, vy * shear, 0];
}

export function windFeltByOscillator(
  wind: WindField,
  posM: Vec3,
  t: Moment,
  naturalHz: number,
  dampingRatio: number,
): [number, number, number] {
  let vx = wind.meanMps[0], vy = wind.meanMps[1];
  for (const w of wind.waves) {
    const resp = oscillatorResponse(w.omegaRadPerS, naturalHz, dampingRatio);
    const gain = Math.min(resp[0]!, 12);
    const delayRad = resp[1]!;
    const timeAngle = TAU * phase(t, w.turnRate);
    const arg = w.waveVecRadPerM[0] * posM[0] + w.waveVecRadPerM[1] * posM[1] - timeAngle + w.phase0Rad - delayRad;
    const c = gain * dcos(arg);
    vx += w.amplitudeMps[0] * c;
    vy += w.amplitudeMps[1] * c;
  }
  return [vx, vy, 0];
}

export function windCarriedDisplacement(
  wind: WindField,
  originM: Vec3,
  t0: Moment,
  t1: Moment,
  carryShare = 1,
): [number, number, number] {
  const dtS = seconds(t1 - t0);
  if (Math.abs(dtS) < 1e-12) return [0, 0, 0];
  let dx = wind.meanMps[0] * dtS * carryShare;
  let dy = wind.meanMps[1] * dtS * carryShare;
  const cx = wind.meanMps[0] * carryShare;
  const cy = wind.meanMps[1] * carryShare;

  for (const w of wind.waves) {
    const wRel = w.waveVecRadPerM[0] * cx + w.waveVecRadPerM[1] * cy - w.omegaRadPerS;
    const a0 = w.waveVecRadPerM[0] * originM[0] + w.waveVecRadPerM[1] * originM[1] + w.phase0Rad - TAU * phase(t0, w.turnRate);
    const integral = Math.abs(wRel) < 1e-6 ? dcos(a0) * dtS : (dsin(a0 + wRel * dtS) - dsin(a0)) / wRel;
    dx += w.amplitudeMps[0] * carryShare * integral;
    dy += w.amplitudeMps[1] * carryShare * integral;
  }
  return [dx, dy, 0];
}

// source: Bernoulli's hanging chain Bessel J0 zeros [2.404826, 5.520078, 8.653728] (OLD-exact-minds plant.rs).
const BESSEL_ROOTS = [2.404826, 5.520078, 8.653728] as const;
const BESSEL_WEIGHTS = [1.6 / 1.0, -1.06 / 5.3, 0.85 / 13.0] as const;

function besselJ0(x: number): number {
  let sum = 1, term = 1;
  const q = -(x * x) / 4;
  for (let k = 1; k <= 20; k++) {
    term *= q / (k * k);
    sum += term;
  }
  return sum;
}

export function hangingRopePointAt(
  wind: WindField,
  anchorM: Vec3,
  t: Moment,
  lengthM: number,
  gravityMps2: number,
  compliancePerMps2: number,
  shareFromTop: number,
): [number, number, number] {
  const s = clamp(shareFromTop, 0, 1);
  if (s <= 0) return [0, 0, 0];
  const l = Math.max(0.05, lengthM);
  const g = Math.max(0.05, gravityMps2);
  const meanPush = vogelWindPush(wind.meanMps);
  let x = meanPush[0]! * compliancePerMps2 * l * s;
  let y = meanPush[1]! * compliancePerMps2 * l * s;
  const gustScale = 1.2 * compliancePerMps2 * Math.max(0.5, wind.speedMps) * l;

  for (let m = 0; m < 3; m++) {
    const root = BESSEL_ROOTS[m]!;
    const modeHz = (root / (2 * TAU)) * Math.sqrt(g / l);
    const felt = windFeltByOscillator(wind, anchorM, t, modeHz, 0.08 + 0.05 * m);
    const shape = BESSEL_WEIGHTS[m]! * besselJ0(root * Math.sqrt(Math.max(0, 1 - s)));
    x += (felt[0] - wind.meanMps[0]) * shape * gustScale;
    y += (felt[1] - wind.meanMps[1]) * shape * gustScale;
  }

  const horiz = vLen([x, y, 0]);
  const maxHoriz = 0.85 * l * s;
  if (horiz > 1e-9) {
    const clamped = (maxHoriz * dtanh(horiz / Math.max(maxHoriz, 1e-9))) / horiz;
    x *= clamped;
    y *= clamped;
  }
  const z = -Math.sqrt(Math.max(0, l * s * l * s - (x * x + y * y)));
  return [x, y, z];
}

// source: Tadrist et al. 2018, J. Fluids Struct. 78:326 — leaf flutter frequency 3–6 Hz nearly independent of wind speed.
export function leafFlutterAnglesRad(wind: WindField, posM: Vec3, t: Moment, seed: number): [rollRad: number, pitchRad: number] {
  const hz = 3.0 + 3.0 * chance01(seed, 'motion.leaf-hz', 1);
  const localWind = windVelocityAt(wind, posM, Math.max(1, posM[2]), t);
  const speed = vLen(localWind);
  const active = smoothStep(0.6, 3.2, speed);
  const envelope = 0.35 + 0.65 * (0.5 + 0.5 * wanderAt(t, 1.25, seed, 'motion.leaf-env'));
  const amp = active * envelope * Math.min(0.55, 0.1 + 0.05 * speed);
  const start = chance01(seed, 'motion.leaf-ph', 2);
  return [amp * dsin(TAU * (phase(t, rate(1 / hz)) + start)), 0.6 * amp * dsin(TAU * (phase(t, rate(1 / (0.71 * hz))) + 0.71 * start) + 1.0)];
}
