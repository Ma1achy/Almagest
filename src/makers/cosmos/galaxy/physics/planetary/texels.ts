import { broken } from '../../../../../core/result';
import { drawNebula, nebulaMap, sliceVolumes, texelShare, type Nebula } from './shape';
import { f32ToF16Bits } from '../../types';

export interface PnTexels { n: number; m: number; rOutPc: number; rmsPc: number; helium: number; texels: Uint16Array<ArrayBuffer>;
  coarse: Uint16Array<ArrayBuffer> }
export const atlasLayout = { PN_UNIT: 64, PN_COARSE: { n: 32, m: 20 } } as const;
export const { PN_UNIT, PN_COARSE } = atlasLayout;
export const shapePc = (N: Nebula) => N.radiusPc / N.edge;

function pack(light: Float32Array, n: number, m: number) {
  const w = n + 2, texels = new Uint16Array(4 * w * w * m);
  for (let k = 0; k < m; k++) for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) {
    let a = i, b = j;
    if (a < 0 || a >= n) { a = Math.min(n - 1, Math.max(0, a)); b = n - 1 - b; }
    if (b < 0 || b >= n) { b = Math.min(n - 1, Math.max(0, b)); a = n - 1 - a; }
    const s = 4 * ((k * n + b) * n + a), t = 4 * ((k * w + j + 1) * w + i + 1);
    for (let c = 0; c < 4; c++) texels[t + c] = f32ToF16Bits(light[s + c]! / PN_UNIT);
  }
  return texels;
}
function shrink(light: Float32Array, n0: number, m0: number, n: number, m: number) {
  const f = n0 / n, g = m0 / m, out = new Float32Array(4 * n * n * m), from = sliceVolumes(m0), to = sliceVolumes(m), before = [0, 0, 0, 0], after = [0, 0, 0, 0];
  if (f % 1 || g % 1) broken(`${n0} x ${m0} does not fold into ${n} x ${m}`, RangeError);
  for (let k = 0; k < m; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = 4 * ((k * n + j) * n + i), s = [0, 0, 0, 0]; let w = 0;
    for (let c = 0; c < g; c++) for (let b = 0; b < f; b++) for (let a = 0; a < f; a++) {
      const x = i * f + a, y = j * f + b, z = k * g + c, v = texelShare(x, y, n0) * from[z]!, q = 4 * ((z * n0 + y) * n0 + x); w += v;
      for (let h = 0; h < 4; h++) s[h]! += v * light[q + h]!;
    }
    const v = texelShare(i, j, n) * to[k]!;
    for (let h = 0; h < 4; h++) { out[o + h] = s[h]! / w; before[h]! += s[h]!; after[h]! += v * out[o + h]!; }
  }
  for (let q = 0; q < out.length; q++) out[q]! *= before[q & 3]! / Math.max(after[q & 3]!, 1e-30);
  return out;
}
export function pnTexels(id: number, n: number, m: number): PnTexels {
  const N = drawNebula(id), map = nebulaMap(N, n, m), pc = shapePc(N), C = PN_COARSE, folds = n % C.n === 0 && m % C.m === 0;
  return {
    n, m, rOutPc: N.rOut * pc, rmsPc: map.rms * N.rOut * pc,
    helium: map.totals[3] / Math.max(map.totals[1], 1e-30),
    texels: pack(map.light, n, m),
    coarse: folds ? pack(shrink(map.light, n, m, C.n, C.m), C.n, C.m) : new Uint16Array(0),
  };
}
