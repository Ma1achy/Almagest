import {
  PI,
  TAU,
  datan2,
  dcos,
  dexp,
  dsin,
  ease5,
  vAdd,
  vCross,
  vDot,
  vLen,
  vScale,
  vSub,
  vUnit,
  type Vec3,
} from '../../../makers/shared/motion/det';

export type MutableVec3 = [number, number, number];
export type Basis3 = readonly [MutableVec3, MutableVec3, MutableVec3];

export const ZERO_VEC: Vec3 = [0, 0, 0];
export const AXIS_X: Vec3 = [1, 0, 0];
export const AXIS_Y: Vec3 = [0, 1, 0];
export const AXIS_Z: Vec3 = [0, 0, 1];
export const IDENTITY_BASIS: Basis3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

// source: rosse_motion m.rs fixed-step integrator clock (120 Hz, Hermite interpolated between ticks).
export const MOTION_STEP_HZ = 120;
export const MOTION_STEP_DT = 1 / MOTION_STEP_HZ;

export function vecFlat(v: Vec3): MutableVec3 {
  return [v[0], v[1], 0];
}

export function vecOff(v: Vec3, normal: Vec3): MutableVec3 {
  const proj = vDot(v, normal);
  return [v[0] - normal[0] * proj, v[1] - normal[1] * proj, v[2] - normal[2] * proj];
}

// source: Rodrigues rotation formula matching rosse_motion m.rs turn.
export function turnVec(v: Vec3, axis: Vec3, angleRad: number): MutableVec3 {
  const s = dsin(angleRad);
  const c = dcos(angleRad);
  const kv = vCross(axis, v);
  const kd = vDot(axis, v) * (1 - c);
  return [
    v[0] * c + kv[0] * s + axis[0] * kd,
    v[1] * c + kv[1] * s + axis[1] * kd,
    v[2] * c + kv[2] * s + axis[2] * kd,
  ];
}

export function basisApply(basis: Basis3, v: Vec3): MutableVec3 {
  const [c0, c1, c2] = basis;
  return [
    c0[0] * v[0] + c1[0] * v[1] + c2[0] * v[2],
    c0[1] * v[0] + c1[1] * v[1] + c2[1] * v[2],
    c0[2] * v[0] + c1[2] * v[1] + c2[2] * v[2],
  ];
}

export function basisBack(basis: Basis3, v: Vec3): MutableVec3 {
  return [vDot(basis[0], v), vDot(basis[1], v), vDot(basis[2], v)];
}

export function basisThen(first: Basis3, second: Basis3): Basis3 {
  return [basisApply(first, second[0]), basisApply(first, second[1]), basisApply(first, second[2])];
}

export function basisAbout(axis: Vec3, angleRad: number): Basis3 {
  return [turnVec(AXIS_X, axis, angleRad), turnVec(AXIS_Y, axis, angleRad), turnVec(AXIS_Z, axis, angleRad)];
}

// source: rosse_motion m.rs R::euler (x forward, y left, z up; +pitch nose up, +roll left side up).
export function basisEuler(yawRad: number, pitchRad: number, rollRad: number): Basis3 {
  return basisThen(basisThen(basisAbout(AXIS_Z, yawRad), basisAbout(AXIS_Y, -pitchRad)), basisAbout(AXIS_X, rollRad));
}

export function basisLook(forward: Vec3, up: Vec3): Basis3 {
  const f = vUnit(forward, AXIS_X);
  let y = vCross(up, f);
  if (vLen(y) < 1e-6) {
    y = vCross(AXIS_X, f);
    if (vLen(y) < 1e-6) y = [0, 1, 0];
  }
  const yu = vUnit(y, AXIS_Y);
  return [f, yu, vCross(f, yu)];
}

export function basisArc(fromDir: Vec3, toDir: Vec3): Basis3 {
  const a = vUnit(fromDir, AXIS_X);
  const b = vUnit(toDir, AXIS_X);
  const k = vCross(a, b);
  const s = vLen(k);
  if (s < 1e-9) {
    if (vDot(a, b) > 0) return IDENTITY_BASIS;
    const ortho = Math.abs(a[0]) < 0.9 ? vCross(a, AXIS_X) : vCross(a, AXIS_Y);
    return basisAbout(vUnit(ortho, AXIS_Y), PI);
  }
  return basisAbout(vScale(k, 1 / s), datan2(s, vDot(a, b)));
}

export function basisToQuat(basis: Basis3): [number, number, number, number] {
  const [x, y, z] = basis;
  const trace = x[0] + y[1] + z[2];
  if (trace > 0) {
    const s = 2 * Math.sqrt(trace + 1);
    return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, 0.25 * s];
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2]);
    return [0.25 * s, (x[1] + y[0]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  }
  if (y[1] > z[2]) {
    const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2]);
    return [(x[1] + y[0]) / s, 0.25 * s, (y[2] + z[1]) / s, (z[0] - x[2]) / s];
  }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1]);
  return [(z[0] + x[2]) / s, (y[2] + z[1]) / s, 0.25 * s, (x[1] - y[0]) / s];
}

const U64_MASK = 0xffffffffffffffffn;
const SPLIT_A = 0x9e3779b97f4a7c15n;
const SPLIT_B = 0xd1b54a32d192ed03n;
const SPLIT_C = 0xbf58476d1ce4e5b9n;
const SPLIT_D = 0x94d049bb133111ebn;
const INV_POW53 = 1 / 9007199254740992;

export function toU64(n: number | bigint): bigint {
  if (typeof n === 'bigint') return BigInt.asUintN(64, n);
  return BigInt.asUintN(64, BigInt(Math.trunc(n)));
}

// source: SplitMix64 (Steele et al. 2014) matching rosse_motion m.rs hash.
export function splitMixHash64(a: bigint, b: bigint): bigint {
  let z = (BigInt.asUintN(64, a * SPLIT_A) ^ BigInt.asUintN(64, BigInt.asUintN(64, b + SPLIT_B) * SPLIT_C)) & U64_MASK;
  z = BigInt.asUintN(64, (z ^ (z >> 30n)) * SPLIT_C);
  z = BigInt.asUintN(64, (z ^ (z >> 27n)) * SPLIT_D);
  return (z ^ (z >> 31n)) & U64_MASK;
}

export function splitMixChance(seed: bigint, index: bigint): number {
  return Number(splitMixHash64(seed, index) >> 11n) * INV_POW53;
}

// source: rosse_motion m.rs wander — C2 zero-crossing gradient noise in [-1, 1].
export function splitMixWander(x: number, seed: bigint): number {
  const i = Math.floor(x);
  const f = x - i;
  const g0 = 2 * splitMixChance(seed, toU64(i)) - 1;
  const g1 = 2 * splitMixChance(seed, toU64(i + 1)) - 1;
  const e = ease5(f);
  return (g0 * f * (1 - e) + g1 * (f - 1) * e) * 2.2;
}

export interface SpringScalarState {
  value: number;
  velocity: number;
}

// source: exact closed-form underdamped harmonic step matching rosse_motion m.rs spring.
export function springStepScalar(
  state: SpringScalarState,
  goal: number,
  omegaRadPerS: number,
  dampingRatio: number,
  dtS: number,
): void {
  const z = Math.min(dampingRatio, 0.999);
  const d = state.value - goal;
  const a = z * omegaRadPerS;
  const wd = omegaRadPerS * Math.sqrt(1 - z * z);
  const e = dexp(-a * dtS);
  const s = dsin(wd * dtS);
  const c = dcos(wd * dtS);
  const k = (state.velocity + a * d) / wd;
  state.value = goal + e * (d * c + k * s);
  state.velocity = e * (state.velocity * c - (a * k + wd * d) * s);
}

export function springStepVec3(
  value: MutableVec3,
  velocity: MutableVec3,
  goal: Vec3,
  omegaRadPerS: number,
  dampingRatio: number,
  dtS: number,
): void {
  const tmp: SpringScalarState = { value: 0, velocity: 0 };
  for (let axis = 0; axis < 3; axis++) {
    tmp.value = value[axis]!;
    tmp.velocity = velocity[axis]!;
    springStepScalar(tmp, goal[axis]!, omegaRadPerS, dampingRatio, dtS);
    value[axis] = tmp.value;
    velocity[axis] = tmp.velocity;
  }
}

export function vecMix(a: Vec3, b: Vec3, share: number): MutableVec3 {
  return vAdd(a, vSub(b, a), share);
}

export function vecUnitScale(v: Vec3): MutableVec3 {
  const l = Math.max(vLen(v), 1e-12);
  return [v[0] / l, v[1] / l, v[2] / l];
}

export { PI, TAU };
