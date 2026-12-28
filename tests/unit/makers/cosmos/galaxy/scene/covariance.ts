import { quatToMat3 } from '../../../../../../src/makers/cosmos/galaxy/scene/deformation';
import { RADIATIVE_SPLAT_3D_FLOATS } from '../../../../../../src/makers/cosmos/galaxy/types';

export const F = RADIATIVE_SPLAT_3D_FLOATS;
export const softplus = (x: number): number => (x > 20 ? x : Math.log1p(Math.exp(x)));

export function covariance(buf: Float32Array, i: number): Float64Array {
  const o = i * F;
  const R = quatToMat3(buf[o + 8]!, buf[o + 9]!, buf[o + 10]!, buf[o + 11]!, new Float64Array(9));
  const s = [buf[o + 4]!, buf[o + 5]!, buf[o + 6]!];
  const S = new Float64Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let k = 0; k < 3; k++) acc += R[r * 3 + k]! * s[k]! * s[k]! * R[c * 3 + k]!;
      S[r * 3 + c] = acc;
    }
  }
  return S;
}

export const f16 = (h: number): number => {
  const s = h & 0x8000 ? -1 : 1, e = (h >>> 10) & 31, m = h & 1023;
  return e === 0 ? s * 2 ** -14 * m / 1024 : e === 31 ? NaN : s * 2 ** (e - 15) * (1 + m / 1024);
};

export const frob = (A: Float64Array): number => Math.sqrt(A.reduce((a, v) => a + v * v, 0));
