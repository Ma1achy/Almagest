import type { Mat3 } from './map';
import { symEigen3 } from './eigenbasis';
import { DEFORM_SIGMA_MIN, DEFORM_SIGMA_MAX, DEFORM_ANISOTROPY_MAX } from './axes';

export function mul3(A: Mat3, B: Mat3, out: Mat3): Mat3 {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = A[r * 3]! * B[c]! + A[r * 3 + 1]! * B[3 + c]! + A[r * 3 + 2]! * B[6 + c]!;
    }
  }
  return out;
}

export function transpose3(A: Mat3, out: Mat3): Mat3 {
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[c * 3 + r] = A[r * 3 + c]!;
  return out;
}

export function det3(A: Mat3): number {
  return (
    A[0]! * (A[4]! * A[8]! - A[5]! * A[7]!) -
    A[1]! * (A[3]! * A[8]! - A[5]! * A[6]!) +
    A[2]! * (A[3]! * A[7]! - A[4]! * A[6]!)
  );
}

export function polarWorkspace() {
  return {
    F: new Float64Array(9), Ft: new Float64Array(9), FtF: new Float64Array(9),
    U: new Float64Array(9), V: new Float64Array(9), w: new Float64Array(3),
    sig: [0, 0, 0], sc: [0, 0, 0], ok: [false, false, false],
  };
}

export function clampDeformation(J: Mat3, scale: number, rotationOnly = false,
  workspace = polarWorkspace(), sigmaMax = DEFORM_SIGMA_MAX): boolean {
  if (!svdOfDeformation(J, scale, workspace, rotationOnly)) return false;
  const { sig, sc } = workspace;
  for (let k = 0; k < 3; k++) sc[k] = rotationOnly ? 1 : Math.min(Math.max(sig[k]!, DEFORM_SIGMA_MIN), sigmaMax);
  const floor = Math.max(...sc) / DEFORM_ANISOTROPY_MAX;
  for (let k = 0; k < 3; k++) sc[k] = Math.max(sc[k]!, floor);
  rebuildDeformation(J, scale, workspace);
  return true;
}

export function rebuildDeformation(J: Mat3, scale: number, workspace: ReturnType<typeof polarWorkspace>): void {
  const { U, V, sc } = workspace;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let k = 0; k < 3; k++) acc += U[r * 3 + k]! * sc[k]! * V[c * 3 + k]!;
      J[r * 3 + c] = scale * acc;
    }
  }
}

export function svdOfDeformation(J: Mat3, scale: number, workspace: ReturnType<typeof polarWorkspace>,
  rotationOnly = false): boolean {
  const { F, Ft, FtF, V, w, U, sig, ok } = workspace;
  for (let k = 0; k < 9; k++) F[k] = J[k]! / scale;
  transpose3(F, Ft);
  mul3(Ft, F, FtF);
  symEigen3(FtF, V, w);
  const tolerance = 1e-7 * Math.max(1, Math.sqrt(Math.max(w[0]!, w[1]!, w[2]!)));
  let nOk = 0;
  for (let k = 0; k < 3; k++) {
    sig[k] = Math.sqrt(Math.max(w[k]!, 0));
    ok[k] = sig[k]! > tolerance;
    if (ok[k]) {
      for (let r = 0; r < 3; r++) {
        U[r * 3 + k] =
          (F[r * 3]! * V[k]! + F[r * 3 + 1]! * V[3 + k]! + F[r * 3 + 2]! * V[6 + k]!) / sig[k]!;
      }
      nOk++;
    }
  }
  if (nOk < 2) {
    return false;
  }
  if (nOk === 2) {
    const m = ok.indexOf(false);
    const a = (m + 1) % 3;
    const b = (m + 2) % 3;
    U[m] = U[3 + a]! * U[6 + b]! - U[6 + a]! * U[3 + b]!;
    U[3 + m] = U[6 + a]! * U[b]! - U[a]! * U[6 + b]!;
    U[6 + m] = U[a]! * U[3 + b]! - U[3 + a]! * U[b]!;
  }
  if (rotationOnly && det3(U) * det3(V) < 0) {
    const m = sig.indexOf(Math.min(...sig));
    for (let r = 0; r < 3; r++) U[r * 3 + m] = -U[r * 3 + m]!;
  }
  return true;
}

export function boundNeedle(w: Float64Array, sx: number, sy: number, sz: number,
  anisotropyMax = DEFORM_ANISOTROPY_MAX): void {
  const lo = Math.min(sx, sy, sz);
  const hi = Math.max(sx, sy, sz);
  const mid = sx + sy + sz - lo - hi;
  const limit = Math.max(hi / Math.max(mid, 1e-12), anisotropyMax);
  let kMax = 0;
  for (let k = 1; k < 3; k++) if (w[k]! > w[kMax]!) kMax = k;
  const a = (kMax + 1) % 3;
  const b = (kMax + 2) % 3;
  const kMid = w[a]! >= w[b]! ? a : b;
  const floor = w[kMax]! / (limit * limit);
  if (w[kMid]! < floor) w[kMid] = floor;
}

export function covarianceOf(R: Mat3, sx: number, sy: number, sz: number, out: Mat3): Mat3 {
  const v0 = sx * sx, v1 = sy * sy, v2 = sz * sz;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = R[r * 3]! * v0 * R[c * 3]! + R[r * 3 + 1]! * v1 * R[c * 3 + 1]! + R[r * 3 + 2]! * v2 * R[c * 3 + 2]!;
    }
  }
  return out;
}

const sandwichTmp = new Float64Array(9);
export function sandwich(J: Mat3, C: Mat3, out: Mat3): Mat3 {
  mul3(J, C, sandwichTmp);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = sandwichTmp[r * 3]! * J[c * 3]! + sandwichTmp[r * 3 + 1]! * J[c * 3 + 1]! + sandwichTmp[r * 3 + 2]! * J[c * 3 + 2]!;
    }
  }
  return out;
}
