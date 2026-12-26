// The old maker's own text (cloud/living-places adea8756b, photoreal/tools/objects/terrain/noise.ts): only where it imports from is changed. Do not edit; ask it from outside.
// Gradient noise without its gradient: on a plane (4 corners) and in space (8 corners). Unit variance, integer hashing as in planet-surfaces/core.ts, so WGSL gives the same field.
import { hash4 } from './core';
const N = 256, CX = new Float64Array(N), CY = new Float64Array(N), GX = new Float64Array(N), GY = new Float64Array(N), GZ = new Float64Array(N);
for (let i = 0; i < N; i++) { const a = i / N * 2 * Math.PI, z = 1 - (2 * i + 1) / N, b = i * 2.399963229728653, r = Math.sqrt(1 - z * z); CX[i] = Math.cos(a) * 4.636; CY[i] = Math.sin(a) * 4.636; GX[i] = r * Math.cos(b) * 5.2423; GY[i] = r * Math.sin(b) * 5.2423; GZ[i] = z * 5.2423; }
const h2 = (x: number, y: number, s: number) => { let h = (Math.imul(x, 0x8da6b343) + Math.imul(y, 0xd8163841) + Math.imul(s, 0x165667b1)) | 0; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return (h ^ (h >>> 15)) & 255; };
/** Noise on a plane. */
export function flat(x: number, y: number, s: number): number {
  s |= 0; const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10), p = h2(i, j, s), q = h2(i + 1, j, s), r = h2(i, j + 1, s), t = h2(i + 1, j + 1, s);
  const e = CX[p]! * a + CY[p]! * b, f = CX[q]! * (a - 1) + CY[q]! * b, g = CX[r]! * a + CY[r]! * (b - 1), h = CX[t]! * (a - 1) + CY[t]! * (b - 1); return (e + (f - e) * u) * (1 - v) + (g + (h - g) * u) * v;
}
/** Noise in space. */
export function space(x: number, y: number, z: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10), w = c * c * c * (c * (c * 6 - 15) + 10);
  let o = 0; for (let d = 0; d < 2; d++) { let q = 0; for (let e = 0; e < 2; e++) { const m = hash4(i, j + e, k + d, s) & 255, n = hash4(i + 1, j + e, k + d, s) & 255, B = b - e, C = c - d, p = GX[m]! * a + GY[m]! * B + GZ[m]! * C, r = GX[n]! * (a - 1) + GY[n]! * B + GZ[n]! * C; q += (e ? v : 1 - v) * (p + (r - p) * u); } o += (d ? w : 1 - w) * q; } return o;
}
