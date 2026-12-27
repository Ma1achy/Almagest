import { stream, streamId, streamOf } from '../../core/stream';
import type { Vector3 } from '../../core/light/sunlight';
import { steps, window, words, type Moment } from '../../universe/time/clock';
import { specificGasConstant, type VapourRecord, type WeatherWorld } from './records';

const GRAD_X = new Float64Array(256);
const GRAD_Y = new Float64Array(256);
const GRAD_Z = new Float64Array(256);
// source: Fibonacci sphere lattice for isotropic 3D gradient noise
for (let i = 0; i < 256; i++) {
  const z = 1 - (2 * i + 1) / 256;
  const angle = i * 2.399963229728653;
  const r = Math.sqrt(1 - z * z);
  GRAD_X[i] = r * Math.cos(angle);
  GRAD_Y[i] = r * Math.sin(angle);
  GRAD_Z[i] = z;
}

// source: empirical variance normalisation of 3D quintic gradient noise on unit lattice
const NOISE_UNIT_SCALE = 5.2423;

export function clampValue(value: number, low: number, high: number): number {
  return value < low ? low : value > high ? high : value;
}

export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function lerpValue(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothRange(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-12) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / span);
  return t * t * (3 - 2 * t);
}

export function dot3(a: Vector3, b: Vector3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross3(a: Vector3, b: Vector3): Vector3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function unit3(v: Vector3): Vector3 {
  const length = Math.hypot(v[0], v[1], v[2]);
  return length > 1e-12 ? [v[0] / length, v[1] / length, v[2] / length] : [0, 0, 1];
}

export function tangentProject(vec: Vector3, normal: Vector3): Vector3 {
  const radial = dot3(vec, normal);
  return [vec[0] - radial * normal[0], vec[1] - radial * normal[1], vec[2] - radial * normal[2]];
}

export function localEastNorth(dir: Vector3): { east: Vector3; north: Vector3; poleWeight: number } {
  const horiz = Math.hypot(dir[0], dir[1]);
  if (horiz > 1e-6) {
    const east: Vector3 = [-dir[1] / horiz, dir[0] / horiz, 0];
    return { east, north: cross3(dir, east), poleWeight: horiz };
  }
  const east: Vector3 = [0, 1, 0];
  return { east, north: cross3(dir, east), poleWeight: 0 };
}

export function eastNorthToTangent(dir: Vector3, eastMS: number, northMS: number): Vector3 {
  const { east, north, poleWeight } = localEastNorth(dir);
  const scale = smoothRange(0, 0.02, poleWeight);
  const e = eastMS * scale;
  const n = northMS * scale;
  return [
    east[0] * e + north[0] * n,
    east[1] * e + north[1] * n,
    east[2] * e + north[2] * n,
  ];
}

export function tangentToEastNorth(dir: Vector3, vec: Vector3): [eastMS: number, northMS: number] {
  const { east, north } = localEastNorth(dir);
  return [dot3(vec, east), dot3(vec, north)];
}

export function greatCircleDistanceM(a: Vector3, b: Vector3, radiusM: number): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  const chord = Math.hypot(dx, dy, dz);
  return 2 * radiusM * Math.asin(clampValue(0.5 * chord, 0, 1));
}

export function transportOnSphere(dir: Vector3, tangentVelMS: Vector3, dtS: number, radiusM: number): Vector3 {
  const speed = Math.hypot(tangentVelMS[0], tangentVelMS[1], tangentVelMS[2]);
  if (speed < 1e-9 || Math.abs(dtS) < 1e-12) return dir;
  const angle = (speed * dtS) / radiusM;
  const invSpeed = 1 / speed;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  return unit3([
    dir[0] * cosA + tangentVelMS[0] * invSpeed * sinA,
    dir[1] * cosA + tangentVelMS[1] * invSpeed * sinA,
    dir[2] * cosA + tangentVelMS[2] * invSpeed * sinA,
  ]);
}

export function rotateAroundZ(dir: Vector3, angleRad: number): Vector3 {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return [dir[0] * c - dir[1] * s, dir[0] * s + dir[1] * c, dir[2]];
}

const CELL_X = streamId('weather.noise.x');
const CELL_Y = streamId('weather.noise.y');
const CELL_Z = streamId('weather.noise.z');

function latticeHash(ix: number, iy: number, iz: number, seed: number): number {
  return streamOf(streamOf(streamOf(seed, CELL_X, ix), CELL_Y, iy), CELL_Z, iz);
}

export const sphereNoise3 = (x: number, y: number, z: number, seed: number): number => sphereNoiseWithGrad3(x, y, z, seed).value;

export function sphereNoiseWithGrad3(
  x: number,
  y: number,
  z: number,
  seed: number,
): { value: number; grad: Vector3 } {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const du = 30 * fx * fx * (fx - 1) * (fx - 1);
  const dv = 30 * fy * fy * (fy - 1) * (fy - 1);
  const dw = 30 * fz * fz * (fz - 1) * (fz - 1);
  let sum = 0;
  let gx = 0;
  let gy = 0;
  let gz = 0;
  for (let corner = 0; corner < 8; corner++) {
    const a = corner & 1;
    const b = (corner >> 1) & 1;
    const c = corner >> 2;
    const idx = latticeHash(ix + a, iy + b, iz + c, seed) & 255;
    const rx = GRAD_X[idx]!;
    const ry = GRAD_Y[idx]!;
    const rz = GRAD_Z[idx]!;
    const wx = a ? u : 1 - u;
    const wy = b ? v : 1 - v;
    const wz = c ? w : 1 - w;
    const val = rx * (fx - a) + ry * (fy - b) + rz * (fz - c);
    const weight = wx * wy * wz;
    sum += weight * val;
    gx += weight * rx + (a ? du : -du) * wy * wz * val;
    gy += weight * ry + (b ? dv : -dv) * wx * wz * val;
    gz += weight * rz + (c ? dw : -dw) * wx * wy * val;
  }
  return {
    value: sum * NOISE_UNIT_SCALE,
    grad: [gx * NOISE_UNIT_SCALE, gy * NOISE_UNIT_SCALE, gz * NOISE_UNIT_SCALE],
  };
}

export function windowSeed(worldSeed: number, streamName: string, windowNumber: bigint, slot: number): number {
  const [low, high] = words(windowNumber);
  const base = stream(worldSeed, streamName, slot);
  return streamOf(streamOf(base, CELL_X, low), CELL_Y, high);
}

export function drawUnit(seed: number, drawIndex: number): number {
  return streamOf(seed, CELL_Z, drawIndex) / 4294967296;
}

export function advectedSpherePatch(
  dir: Vector3,
  moment: Moment,
  radiusM: number,
  wavelengthM: number,
  lifeS: number,
  driftTangentMS: Vector3,
  worldSeed: number,
  streamName: string,
): number {
  const lengthTicks = steps(lifeS);
  const halfTicks = lengthTicks >> 1n;
  const freq = radiusM / Math.max(wavelengthM, 1);
  let total = 0;
  for (let phaseIdx = 0; phaseIdx < 2; phaseIdx++) {
    const win = window(moment, lengthTicks, phaseIdx === 0 ? 0n : halfTicks);
    const weight = Math.sin(Math.PI * win.share);
    const ageFromMidS = (win.share - 0.5) * lifeS;
    const advected = transportOnSphere(dir, driftTangentMS, -ageFromMidS, radiusM);
    const seed = windowSeed(worldSeed, streamName, win.number, phaseIdx);
    total += weight * sphereNoise3(
      advected[0] * freq + 13.7 * phaseIdx,
      advected[1] * freq - 9.3 * phaseIdx,
      advected[2] * freq + 5.1 * phaseIdx,
      seed,
    );
  }
  return total;
}

export function advectedStreamCurl(
  dir: Vector3,
  moment: Moment,
  radiusM: number,
  wavelengthM: number,
  lifeS: number,
  angularDriftRadS: number,
  worldSeed: number,
  streamName: string,
): { value: number; curl: Vector3 } {
  const lengthTicks = steps(lifeS);
  const halfTicks = lengthTicks >> 1n;
  const freq = radiusM / Math.max(wavelengthM, 1);
  let totalValue = 0;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let phaseIdx = 0; phaseIdx < 2; phaseIdx++) {
    const win = window(moment, lengthTicks, phaseIdx === 0 ? 0n : halfTicks);
    const weight = Math.sin(Math.PI * win.share);
    const ageFromMidS = (win.share - 0.5) * lifeS;
    const turn = -angularDriftRadS * ageFromMidS;
    const rotated = rotateAroundZ(dir, turn);
    const seed = windowSeed(worldSeed, streamName, win.number, phaseIdx);
    const sample = sphereNoiseWithGrad3(
      rotated[0] * freq + 17.3 * phaseIdx,
      rotated[1] * freq - 11.1 * phaseIdx,
      rotated[2] * freq + 6.7 * phaseIdx,
      seed,
    );
    const cosT = Math.cos(turn);
    const sinT = Math.sin(turn);
    const gx = (sample.grad[0] * cosT + sample.grad[1] * sinT) * freq;
    const gy = (-sample.grad[0] * sinT + sample.grad[1] * cosT) * freq;
    const gz = sample.grad[2] * freq;
    const curl = cross3(dir, [gx, gy, gz]);
    const scale = (weight * wavelengthM) / (radiusM * 2.6);
    totalValue += weight * sample.value;
    cx += curl[0] * scale;
    cy += curl[1] * scale;
    cz += curl[2] * scale;
  }
  return { value: totalValue, curl: [cx, cy, cz] };
}

export function saturationVapourPressurePa(vapour: VapourRecord, temperatureK: number): number {
  // source: Clausius-Clapeyron equation with constant latent heat
  const safeT = Math.max(temperatureK, 20);
  const exponent = (vapour.latentHeatJKg / vapour.gasConstantJKgK) * (1 / vapour.triplePointK - 1 / safeT);
  return vapour.triplePressurePa * Math.exp(clampValue(exponent, -60, 25));
}

export function iceSaturationVapourPressurePa(vapour: VapourRecord, temperatureK: number): number {
  // source: Clausius-Clapeyron over ice with sublimation heat 1.133 * Lv (whole-weather state.rs)
  const safeT = Math.max(temperatureK, 20);
  const exponent = (1.133 * vapour.latentHeatJKg / vapour.gasConstantJKgK) * (1 / vapour.triplePointK - 1 / safeT);
  return vapour.triplePressurePa * Math.exp(clampValue(exponent, -60, 25));
}

export function saturationMixingRatio(world: WeatherWorld, temperatureK: number, pressurePa: number): number {
  const safeP = Math.max(pressurePa, 1);
  const vapourPa = Math.min(saturationVapourPressurePa(world.vapour, temperatureK), 0.5 * safeP);
  const gasRatio = specificGasConstant(world) / world.vapour.gasConstantJKgK;
  return (gasRatio * vapourPa) / Math.max(safeP - vapourPa, 0.25 * safeP);
}

export function dryLapseRateKM(world: WeatherWorld): number {
  // source: dry adiabatic lapse rate g / cp in K/m
  return world.gravityMS2 / world.heatCapacityJKgK;
}

export function moistLapseRateKM(world: WeatherWorld, temperatureK: number, pressurePa: number): number {
  // source: saturated adiabatic lapse rate (Holton, An Introduction to Dynamic Meteorology)
  const safeT = Math.max(temperatureK, 30);
  const qs = saturationMixingRatio(world, safeT, pressurePa);
  const rDry = specificGasConstant(world);
  const lv = world.vapour.latentHeatJKg;
  const rv = world.vapour.gasConstantJKgK;
  const num = 1 + (lv * qs) / (rDry * safeT);
  const den = 1 + (lv * lv * qs) / (world.heatCapacityJKgK * rv * safeT * safeT);
  return dryLapseRateKM(world) * (num / den);
}

export function scaleHeightM(world: WeatherWorld, temperatureK: number): number {
  return (specificGasConstant(world) * Math.max(temperatureK, 30)) / world.gravityMS2;
}

export function depthScaleRatio(world: WeatherWorld): number {
  // source: atmospheric scale height relative to Earth (whole-weather state.rs deep())
  const earthScaleM = (287 * 300) / 9.81;
  return scaleHeightM(world, world.meanTemperatureK) / earthScaleM;
}

export function tropopauseHeightM(world: WeatherWorld, sinLat: number): number {
  const absLatDeg = Math.asin(clampValue(Math.abs(sinLat), 0, 1)) * 180 / Math.PI;
  const depth = depthScaleRatio(world);
  // source: whole-weather state.rs EARTH lid [16.5, 9.0] km scaled by atmospheric depth ratio
  const latBlend = smoothRange(18, 62, absLatDeg);
  return lerpValue(16500, 9000, latBlend) * clampValue(depth, 0.4, 6);
}

export function dewPointK(world: WeatherWorld, mixingRatio: number, pressurePa: number): number {
  const ratio = specificGasConstant(world) / world.vapour.gasConstantJKgK;
  const vapourPa = Math.max((mixingRatio * pressurePa) / (ratio + mixingRatio), 1e-12);
  const invT = 1 / world.vapour.triplePointK
    - (world.vapour.gasConstantJKgK / world.vapour.latentHeatJKg) * Math.log(vapourPa / world.vapour.triplePressurePa);
  return 1 / Math.max(invT, 1e-4);
}
