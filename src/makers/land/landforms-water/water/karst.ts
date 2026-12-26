// Limestone country: hollows, cones and towers.
// Cause: soluble rock (limestone; on Titan perhaps organic ice), rain and joints. Water sinks where joints cross; each hollow deepens until it
// meets the water table, then only widens, undercut at its foot. What the widening floors have not reached yet are the cones and towers.
// One rule, one age: hollows in a plateau (young), star-shaped hollows between cones, then steep towers alone on a plain (old).
import { type Region, Rand, clamp, cover, f2, h2, n2, smooth } from '../region.ts';

export interface KarstIn { spacing: number; plateau: number; table: number; deepen: number; widen: number; age: (x: number, y: number) => number; steep: number }   // rates in m per Myr; age in Myr
export function karst(r: Region, q: KarstIn): Float32Array {
  const { n, dx } = r, N = n * n, S = n * dx, C = q.spacing, m = Math.ceil(S / C) + 2, floor = new Float32Array(N), tilt = new Rand(r.seed).u() * 3; const cs = Math.cos(tilt), sn = Math.sin(tilt); void Rand;
  const P: Float64Array = new Float64Array(m * m * 4); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const h = h2(i, j, r.seed + 1), k = (j * m + i) * 4; P[k] = (i - 0.5 + 0.9 * (h & 255) / 255) * C; P[k + 1] = (j - 0.5 + 0.9 * ((h >>> 8) & 255) / 255) * C; P[k + 2] = 0.35 + 1.3 * ((h >>> 16) & 255) / 255; P[k + 3] = (h >>> 24) / 255; }
  const forest = cover(r, 'forest'), grass = cover(r, 'grass');
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, X = (x + 0.5) * dx, Y = (y + 0.5) * dx, a = q.age(X, Y), wx = X + f2(X, Y, C * 0.9, C * 0.10, 0.9, dx * 3, r.seed + 5), wy = Y + f2(X + 999, Y, C * 0.9, C * 0.10, 0.9, dx * 3, r.seed + 6), gi = Math.floor(wx / C + 0.5), gj = Math.floor(wy / C + 0.5), roof = q.plateau * (1 + 0.22 * n2(X / 900, Y / 900, r.seed + 7) + 0.12 * n2(X / 260, Y / 260, r.seed + 8));
    let z = 1e9, wall = 1e9; for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) { const gx = gi + c, gy = gj + b; if (gx < 0 || gy < 0 || gx >= m || gy >= m) continue; const k = (gy * m + gx) * 4, ex = wx - P[k]!, ey = wy - P[k + 1]!, u = ex * cs + ey * sn, v = ey * cs - ex * sn, d = Math.sqrt(Math.sqrt(u * u * u * u * 1.6 + v * v * v * v * 0.8 + 1.6 * u * u * v * v)), rate = P[k + 2]!, drop = Math.min(rate * q.deepen * a, roof - q.table), t0 = (roof - q.table) / (rate * q.deepen), R = Math.max(0, a - t0) * q.widen * (0.6 + 0.8 * P[k + 3]!) * rate, e = d - R;
      // foot on the floor, steep side, rounded top: the longer the floor has been at the water table, the steeper the side
      const mature = smooth(0, 60, R), s = q.steep * (0.45 + 0.55 * mature) , bot = roof - drop, side = e <= 0 ? bot + e * 0.0 : bot + (1 - Math.exp(-e * s / (roof - q.table) * (0.7 + 1.1 * mature))) * drop * 1.02; if (side < z) z = side; if (e < wall) wall = e; }
    z = Math.min(z, roof); floor[i] = smooth(6, -4, wall) * smooth(q.table + 12, q.table + 3, z); r.rock[i] = z; void clamp;
  }
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x, s = Math.hypot(r.rock[i + 1]! - r.rock[i - 1]!, r.rock[i + n]! - r.rock[i - n]!) / 2 / dx, X = x * dx, Y = y * dx, k = f2(X, Y, 90, 0.7, 0.5, 2 * dx, r.seed + 11); forest[i] = smooth(6.5, 3, s + 2.4 * k) * (1 - floor[i]!) * 0.95; grass[i] = floor[i]!; }
  return floor;
}
