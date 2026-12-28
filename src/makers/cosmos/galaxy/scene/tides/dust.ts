import type { Vec3, Mat3, DeformationMap } from './map';
import { DEFORM_SIGMA_MIN, DEFORM_ANISOTROPY_MAX } from './axes';
import { polarWorkspace } from './matrix';

export const DUST_TAU_GAIN_MAX = 1.25;
export const FLOW_SAGITTA = 0.125;
export const FLOW_SIGMA_MAX = 6.0;
export const FLOW_CUT_MIN = 0.8;
export const FLOW_ANISOTROPY_MAX = DEFORM_ANISOTROPY_MAX;
export const DUST_ALIGN = 1.0;

export function inPlaneShear(J: Mat3, scale: number): number {
  const a = (J[0]! ** 2 + J[3]! ** 2 + J[6]! ** 2) / (scale * scale);
  const b = (J[0]! * J[1]! + J[3]! * J[4]! + J[6]! * J[7]!) / (scale * scale);
  const c = (J[1]! ** 2 + J[4]! ** 2 + J[7]! ** 2) / (scale * scale);
  const h = Math.hypot(0.5 * (a - c), b);
  const hi = 0.5 * (a + c) + h;
  const lo = Math.max(0.5 * (a + c) - h, 1e-12 * hi);
  return 0.5 * Math.log(hi / lo);
}

export const DUST_FLOW_THICKNESS = 0.35;

export function flowDisturbance(J: Mat3, scale: number, stretch: number): number {
  const a = Math.min(Math.max((inPlaneShear(J, scale) - 0.1) / 0.6, 0), 1);
  const b = Math.min(Math.max((stretch - 1.15) / 0.45, 0), 1);
  const t = Math.max(a, b);
  return t * t * (3 - 2 * t);
}

const alignT: Vec3 = [0, 0, 0];
const alignV: Vec3 = [0, 0, 0];
const alignU: Vec3 = [0, 0, 0];

export function alignDustToFlow(C: Mat3, sx: number, sy: number, sz: number,
  workspace: ReturnType<typeof polarWorkspace>, weight: number): void {
  if (!(weight > 0)) return;
  const { V, sig } = workspace;
  const k1 = sig[0]! >= sig[1]! ? (sig[0]! >= sig[2]! ? 0 : 2) : sig[1]! >= sig[2]! ? 1 : 2;
  const k3 = sx <= sy ? (sx <= sz ? 0 : 2) : sy <= sz ? 1 : 2;
  const p = k3 === 0 ? sy : sx;
  const q = k3 === 2 ? sy : sz;
  const a = Math.max(p, q);
  const b = Math.min(p, q);
  const t = alignT, v = alignV, u = alignU;
  v[0] = V[k1]!; v[1] = V[3 + k1]!; v[2] = V[6 + k1]!;
  t[0] = -v[2] * v[0]; t[1] = -v[2] * v[1]; t[2] = 1 - v[2] * v[2];
  const lt = Math.hypot(t[0], t[1], t[2]);
  if (lt < 1e-6) return;
  for (let k = 0; k < 3; k++) t[k] = t[k]! / lt;
  u[0] = t[1] * v[2] - t[2] * v[1]; u[1] = t[2] * v[0] - t[0] * v[2]; u[2] = t[0] * v[1] - t[1] * v[0];
  const thin = Math.max(k3 === 0 ? sx : k3 === 1 ? sy : sz, DUST_FLOW_THICKNESS * Math.sqrt(a * b));
  const a2 = a * a, b2 = b * b, c2 = thin * thin;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const al = a2 * v[r]! * v[c]! + b2 * u[r]! * u[c]! + c2 * t[r]! * t[c]!;
      C[r * 3 + c] = C[r * 3 + c]! + weight * (al - C[r * 3 + c]!);
    }
  }
}

export function flowProbe() {
  return {
    a: [0, 0, 0] as Vec3, b: [0, 0, 0] as Vec3, c: [0, 0, 0] as Vec3,
    t: [0, 0, 0] as Vec3, dv: [0, 0, 0] as Vec3, m: [0, 0, 0] as Vec3,
  };
}

export function boundFlowStretch(map: DeformationMap, px: number, py: number, pz: number, C: Mat3,
  workspace: ReturnType<typeof polarWorkspace>, probe: ReturnType<typeof flowProbe>, centre?: Vec3): void {
  const { sig, sc, U, V } = workspace;
  for (let k = 0; k < 3; k++) sc[k] = Math.min(Math.max(sig[k]!, DEFORM_SIGMA_MIN), FLOW_SIGMA_MAX);
  const k1 = sig[0]! >= sig[1]! ? (sig[0]! >= sig[2]! ? 0 : 2) : sig[1]! >= sig[2]! ? 1 : 2;
  if (map.flowPoint && sig[k1]! > 1.05) {
    const v0 = V[k1]!, v1 = V[3 + k1]!, v2 = V[6 + k1]!;
    const h = Math.sqrt(Math.max(
      v0 * (C[0]! * v0 + C[1]! * v1 + C[2]! * v2) +
      v1 * (C[3]! * v0 + C[4]! * v1 + C[5]! * v2) +
      v2 * (C[6]! * v0 + C[7]! * v1 + C[8]! * v2), 0));
    const hp = Math.max(h, map.cellSize?.(px, py) ?? 0);
    const { a, b, c, t, dv, m } = probe;
    map.flowPoint(px + hp * v0, py + hp * v1, pz + hp * v2, a);
    map.flowPoint(px - hp * v0, py - hp * v1, pz - hp * v2, b);
    if (centre) { c[0] = centre[0]; c[1] = centre[1]; c[2] = centre[2]; }
    else map.flowPoint(px, py, pz, c);
    t[0] = U[k1]!; t[1] = U[3 + k1]!; t[2] = U[6 + k1]!;
    let dev = 0;
    for (const e of [a, b]) {
      for (let k = 0; k < 3; k++) m[k] = e[k]! - c[k]!;
      const al = m[0] * t[0] + m[1] * t[1] + m[2] * t[2];
      for (let k = 0; k < 3; k++) m[k] = m[k]! - al * t[k]!;
      const d = Math.hypot(m[0], m[1], m[2]);
      if (d > dev) {
        dev = d;
        dv[0] = m[0]; dv[1] = m[1]; dv[2] = m[2];
      }
    }
    if (dev > 1e-12) {
      const n0 = dv[0] / dev, n1 = dv[1] / dev, n2 = dv[2] / dev;
      m[0] = 0; m[1] = 0; m[2] = 0;
      for (let k = 0; k < 3; k++) {
        const un = (U[k]! * n0 + U[3 + k]! * n1 + U[6 + k]! * n2) * sc[k]! * map.scale;
        for (let r = 0; r < 3; r++) m[r] = m[r]! + V[r * 3 + k]! * un;
      }
      const w2 = m[0] * (C[0]! * m[0] + C[1]! * m[1] + C[2]! * m[2]) +
        m[1] * (C[3]! * m[0] + C[4]! * m[1] + C[5]! * m[2]) +
        m[2] * (C[6]! * m[0] + C[7]! * m[1] + C[8]! * m[2]);
      const allowed = sig[k1]! * (hp / Math.max(h, 1e-12)) * Math.sqrt((FLOW_SAGITTA * Math.sqrt(Math.max(w2, 0))) / dev);
      let widest = 0;
      for (const j of [(k1 + 1) % 3, (k1 + 2) % 3]) {
        const x0 = V[j]!, x1 = V[3 + j]!, x2 = V[6 + j]!;
        const hj = Math.sqrt(Math.max(x0 * (C[0]! * x0 + C[1]! * x1 + C[2]! * x2) +
          x1 * (C[3]! * x0 + C[4]! * x1 + C[5]! * x2) + x2 * (C[6]! * x0 + C[7]! * x1 + C[8]! * x2), 0));
        widest = Math.max(widest, sc[j]! * hj);
      }
      sc[k1] = Math.min(sc[k1]!, Math.max(allowed, FLOW_CUT_MIN * Math.max(sc[(k1 + 1) % 3]!, sc[(k1 + 2) % 3]!, DEFORM_SIGMA_MIN), widest / Math.max(h, 1e-12)));
    }
  }
  const floor = Math.max(sc[0]!, sc[1]!, sc[2]!) / FLOW_ANISOTROPY_MAX;
  for (let k = 0; k < 3; k++) sc[k] = Math.max(sc[k]!, floor);
}
