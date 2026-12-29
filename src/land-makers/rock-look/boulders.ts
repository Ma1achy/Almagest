// Fallen blocks as bodies: broken pieces cut by flat faces, lying on their broad sides, part buried, larger ones further down the slope.
import { bit, hash, n3 } from '../land-kinds/lib.ts'; import { ASK } from './blocks.ts';
export interface Heap { seed: number; /** widths of the size classes drawn as bodies, m, large first */ sizes: readonly number[]; /** share of lattice places with a piece, by place and class 0.. */ cover(x: number, y: number, k: number): number; /** the ground they lie on, m */ ground(x: number, y: number): number; /** corners worn, share of size */ worn: number; rough: number }
export const STONE = { id: 0, size: 1 };
interface Lump { key: number; on: boolean; x: number; y: number; z: number; r: number; m: Float64Array; e: Float64Array; cut: Float64Array; id: number }
const NONE = new Float64Array(0), store = new WeakMap<Heap, Lump[]>();
function lump(H: Heap, k: number, i: number, j: number): Lump {
  let T = store.get(H); if (!T) store.set(H, (T = [])); const at = hash(i, j, k) & 65535, key = (i * 65536 + j) * 8 + k; let L = T[at]; if (L && L.key === key) return L;
  const D = H.sizes[k]!, g = D * 1.05, h = hash(i, j, H.seed + 31 * k), a = hash(h, 1, 3), b = hash(h, 2, 3), x = (i + 0.5 + 0.7 * (bit(h, 0) - 0.5)) * g, y = (j + 0.5 + 0.7 * (bit(h, 10) - 0.5)) * g; L = { key, on: bit(h, 20) < H.cover(x, y, k), x, y, z: 0, r: 0, m: NONE, e: NONE, cut: NONE, id: a };
  if (L.on) { L.m = new Float64Array(9); L.e = new Float64Array(3); L.cut = new Float64Array(12); const s = 0.5 * D * (0.62 + 0.38 * bit(a, 0)), e = [s, s * (0.6 + 0.35 * bit(a, 10)), s * (0.38 + 0.35 * bit(a, 20))]; L.e.set(e); L.r = Math.hypot(e[0]!, e[1]!, e[2]!); const d = 0.4 * D, gx = (H.ground(x + d, y) - H.ground(x - d, y)) / (2 * d), gy = (H.ground(x, y + d) - H.ground(x, y - d)) / (2 * d);
    // lies on its broad face against the slope, tipped a little, turned any way
    let nx = -gx + 0.8 * (bit(b, 0) - 0.5), ny = -gy + 0.8 * (bit(b, 10) - 0.5), nz = 1; const l = 1 / Math.hypot(nx, ny, nz); nx *= l; ny *= l; nz *= l; const t = 6.2831853 * bit(b, 20), c = Math.cos(t), q = Math.sin(t), f = 1 / (1 + nz), ax = 1 - nx * nx * f, ay = -nx * ny * f, az = -nx, bx = ay, by = 1 - ny * ny * f, bz = -ny;
    L.m.set([c * ax + q * bx, c * ay + q * by, c * az + q * bz, c * bx - q * ax, c * by - q * ay, c * bz - q * az, nx, ny, nz]); L.z = H.ground(x, y) + e[2]! * (0.55 + 0.3 * bit(b, 5)) * nz;
    for (let n = 0; n < 3; n++) { const w = hash(a, n, 5), p = 6.2831853 * bit(w, 0), z = 0.9 * (bit(w, 10) - 0.3), u = Math.sqrt(Math.max(0, 1 - z * z)); L.cut.set([u * Math.cos(p), u * Math.sin(p), z, 0], n * 4); L.cut[n * 4 + 3] = (Math.abs(L.cut[n * 4]!) * e[0]! + Math.abs(L.cut[n * 4 + 1]!) * e[1]! + Math.abs(z) * e[2]!) * (0.62 + 0.3 * bit(w, 20)); } }
  T[at] = L; return L;
}
/** Signed distance to the pieces, m; `far` when none is near. up: clearance over the ground. */
export function boulders(H: Heap, x: number, y: number, z: number, up: number, fp: number): number {
  let best = 1e9; const w = ASK.wide ? 3 : 1; for (let k = 0; k < H.sizes.length; k++) { const D = H.sizes[k]!; if (D < 3 * fp) break; if (up > 1.3 * D) { best = Math.min(best, up - 1.1 * D); continue; } const g = D * 1.05, i0 = Math.floor(x / g), j0 = Math.floor(y / g); best = Math.min(best, (w - 0.55) * D);
    for (let j = j0 - w; j <= j0 + w; j++) for (let i = i0 - w; i <= i0 + w; i++) { const L = lump(H, k, i, j); if (!L.on) continue; const dx = x - L.x, dy = y - L.y, dz = z - L.z, r2 = dx * dx + dy * dy + dz * dz, far = Math.sqrt(r2) - L.r; if (far > best) continue; if (far > 0.3 * D) { best = Math.min(best, far); continue; }
      const M = L.m, u = M[0]! * dx + M[1]! * dy + M[2]! * dz, v = M[3]! * dx + M[4]! * dy + M[5]! * dz, w = M[6]! * dx + M[7]! * dy + M[8]! * dz, R = H.worn * D, p = Math.abs(u) - L.e[0]! + R, q = Math.abs(v) - L.e[1]! + R, t = Math.abs(w) - L.e[2]! + R; let d = Math.hypot(Math.max(p, 0), Math.max(q, 0), Math.max(t, 0)) + Math.min(Math.max(p, q, t), 0) - R;
      for (let n = 0; n < 12; n += 4) { const c = u * L.cut[n]! + v * L.cut[n + 1]! + w * L.cut[n + 2]! - L.cut[n + 3]!; if (c > d) d = c; } if (d < 0.12 * D) { const l = 0.3 * D; d += H.rough * D * (n3(x / l, y / l, z / l, L.id & 255) + 0.45 * n3(x / l * 2.3, y / l * 2.3, z / l * 2.3, 7)); } if (d < best) { best = d; STONE.id = L.id; STONE.size = D; } } }
  return best * 0.85;
}
