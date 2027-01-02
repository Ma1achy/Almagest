import * as det from '../../../../../core/math/det';
import type { Mat3 } from './map';

export function symEigen3(S: Mat3, V: Mat3, w: Float64Array): void {
  V.fill(0);
  V[0] = 1;
  V[4] = 1;
  V[8] = 1;
  for (let sweep = 0; sweep < 24; sweep++) {
    const off = S[1]! * S[1]! + S[2]! * S[2]! + S[5]! * S[5]!;
    const diag = S[0]! * S[0]! + S[4]! * S[4]! + S[8]! * S[8]!;
    if (off <= 1e-30 * Math.max(diag, 1e-300)) break;
    for (let pair = 0; pair < 3; pair++) {
      const p = pair === 2 ? 1 : 0;
      const q = pair === 0 ? 1 : 2;
      const apq = S[p * 3 + q]!;
      if (Math.abs(apq) < 1e-300) continue;
      const app = S[p * 4]!;
      const aqq = S[q * 4]!;
      const theta = (aqq - app) / (2 * apq);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1);
      const sn = t * c;
      for (let k = 0; k < 3; k++) {
        const skp = S[k * 3 + p]!;
        const skq = S[k * 3 + q]!;
        S[k * 3 + p] = c * skp - sn * skq;
        S[k * 3 + q] = sn * skp + c * skq;
      }
      for (let k = 0; k < 3; k++) {
        const spk = S[p * 3 + k]!;
        const sqk = S[q * 3 + k]!;
        S[p * 3 + k] = c * spk - sn * sqk;
        S[q * 3 + k] = sn * spk + c * sqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = V[k * 3 + p]!;
        const vkq = V[k * 3 + q]!;
        V[k * 3 + p] = c * vkp - sn * vkq;
        V[k * 3 + q] = sn * vkp + c * vkq;
      }
    }
  }
  w[0] = S[0]!;
  w[1] = S[4]!;
  w[2] = S[8]!;
}

export function canonicalDegenerateBasis(V: Mat3, w: Float64Array): void {
  const tol = 1e-9 * Math.max(Math.abs(w[0]!), Math.abs(w[1]!), Math.abs(w[2]!), 1e-300);
  const eq = (a: number, b: number) => Math.abs(w[a]! - w[b]!) <= tol;
  if (eq(0, 1) && eq(1, 2)) {
    V.fill(0);
    V[0] = 1;
    V[4] = 1;
    V[8] = 1;
    return;
  }
  const u = eq(1, 2) ? 0 : eq(0, 2) ? 1 : eq(0, 1) ? 2 : -1;
  if (u < 0) return;
  const j = u === 0 ? 1 : 0;
  const k = u === 2 ? 1 : 2;
  const ux = V[u]!, uy = V[3 + u]!, uz = V[6 + u]!;
  const ax = Math.abs(ux), ay = Math.abs(uy), az = Math.abs(uz);
  const e = ax <= ay && ax <= az ? 0 : ay <= az ? 1 : 2;
  const d = e === 0 ? ux : e === 1 ? uy : uz;
  let vx = (e === 0 ? 1 : 0) - d * ux;
  let vy = (e === 1 ? 1 : 0) - d * uy;
  let vz = (e === 2 ? 1 : 0) - d * uz;
  const n = det.hypot(vx, vy, vz);
  vx /= n;
  vy /= n;
  vz /= n;
  V[j] = vx;
  V[3 + j] = vy;
  V[6 + j] = vz;
  V[k] = uy * vz - uz * vy;
  V[3 + k] = uz * vx - ux * vz;
  V[6 + k] = ux * vy - uy * vx;
}
