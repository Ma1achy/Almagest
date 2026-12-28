// beta is how much tides hold it back: mean 0.5, spread 0.5, one draw for each cell
// (Paranjape, Sheth & Desjacques 2013, "Excursion set peaks"; numbers from memory).
import { TILE, type Vec3 } from '../interface';
import { defaultCosmology } from '../../core/physics/cosmology';
import { exp, log, whole } from '../../core/math/det';
import { BALLS, RADII, sample, spacing, type Packed, type Region } from '../address/field';
import { floats, kernels } from '../kernels';
import { oneNoise } from '../noise';

export const BETA = { mean: 0.5, spread: 0.5 };
// source: early-universe Python
const EXCLUDE = [1, 1.15, 1.3] as const, FLANK = 2.2;
const D_MAX = 1.02;
export const SURE = 9.3;

const VAR = log(1 + whole(BETA.spread / BETA.mean, 2));
export const tideOf = (seed: number, level: number, x: number, y: number, z: number) => BETA.mean * exp(Math.sqrt(VAR) * oneNoise(x, y, z, 100 + level, seed) - VAR / 2);

/** Peaks known to one tile. Lengths in Mpc from the tile's low corner, so nothing large is rounded. */
export interface Peaks {
  level: number; corner: Vec3;
  count: number; x: Float64Array; y: Float64Array; z: Float64Array;
  /** Step of the ladder, 0 to 2; radius, Mpc. */ rung: Uint8Array; radius: Float64Array;
    born: Float64Array; next: Float64Array;
    cell: Int16Array;
    real: Uint8Array;
  /** Pull on the real ones, Mpc at growth 1. */ pull: Float64Array;
}

export function findPeaks(r: Region, level: number, tile: Vec3, seed: number): Peaks {
  const n = r.n, h = spacing(level), nn = n * n, corner = tile.map(c => c * TILE * h) as Vec3, off = r.lo.map((v, i) => v - tile[i]! * TILE);
  const rows: number[][] = [], sigma = RADII.map(R => defaultCosmology().sigmaRadiusMpc(R * h));
  const around: number[] = [];
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) if (a || b || c) around.push(a * nn + b * n + c);
  const least = defaultCosmology().collapseThreshold / D_MAX, k = kernels();
  for (let g = 0; g < 3; g++) {
    const at = r.smooth[g]!, f = floats(at, whole(n, 3)), up = floats(r.smooth[g + 1]!, whole(n, 3));
    for (let x = 1; x < n - 1; x++) for (let y = 1; y < n - 1; y++) {
      const o = (x * n + y) * n, e = o + n - 1;
      cells: for (let i = k.peak(at, n, o + 1, e, least); i >= 0; i = k.peak(at, n, i + 1, e, least)) {
        const v = f[i]!;
        for (const q of around) if (!(v > f[i + q]!)) continue cells;
        const z = i - o, beta = tideOf(seed, level, r.lo[0] + x, r.lo[1] + y, r.lo[2] + z), free = v - beta * sigma[g]!;
        if (!(free > least)) continue;
        const D = defaultCosmology().collapseThreshold / free, more = up[i]! - beta * sigma[g + 1]!;
        const step = (s: number) => { const a = f[i - s]!, b = f[i + s]!; return Math.max(-0.5, Math.min(0.5, (a - b) / (2 * (a - 2 * v + b) - 1e-30))); };
        const cx = x + off[0]!, cy = y + off[1]!, cz = z + off[2]!;
        rows.push([(cx + step(nn)) * h, (cy + step(n)) * h, (cz + step(1)) * h, g, D, Math.max(more > 0.05 ? defaultCosmology().collapseThreshold / more : 40, D * 1.02), cx, cy, cz]);
      }
    }
  }
  const count = rows.length, col = (c: number) => Float64Array.from(rows, q => q[c]!);
  return {
    level, corner, count, x: col(0), y: col(1), z: col(2), rung: Uint8Array.from(rows, q => q[3]!), radius: Float64Array.from(rows, q => RADII[q[3] as 0 | 1 | 2] * h), born: col(4), next: col(5),
    cell: Int16Array.from(rows.flatMap(q => q.slice(6))), real: new Uint8Array(count), pull: new Float64Array(3 * count),
  };
}

class Near {
  private head: Int32Array; private link: Int32Array; private lo: Vec3; private size: number; private dim: Vec3;
  constructor(readonly p: Peaks, readonly reach: number) {
    const all = [p.x, p.y, p.z];
    this.lo = all.map(a => { let m = Infinity; for (const v of a) m = Math.min(m, v); return m; }) as Vec3;
    this.size = Math.max(reach, spacing(p.level) * 6);
    this.dim = all.map((a, c) => { let m = -Infinity; for (const v of a) m = Math.max(m, v); return p.count ? Math.floor((m - this.lo[c]!) / this.size) + 1 : 1; }) as Vec3;
    this.head = new Int32Array(this.dim[0] * this.dim[1] * this.dim[2]).fill(-1); this.link = new Int32Array(p.count);
    for (let i = p.count - 1; i >= 0; i--) { const b = this.box(p.x[i]!, 0) * this.dim[1] * this.dim[2] + this.box(p.y[i]!, 1) * this.dim[2] + this.box(p.z[i]!, 2); this.link[i] = this.head[b]!; this.head[b] = i; }
  }
  private box(v: number, a: number) { return Math.floor((v - this.lo[a]!) / this.size); }
  each(x: number, y: number, z: number, f: (j: number) => void) {
    if (!this.p.count) return;
    const c = [this.box(x, 0), this.box(y, 1), this.box(z, 2)], d = this.dim;
    for (let i = Math.max(0, c[0]! - 1); i <= Math.min(d[0] - 1, c[0]! + 1); i++) for (let j = Math.max(0, c[1]! - 1); j <= Math.min(d[1] - 1, c[1]! + 1); j++) for (let k = Math.max(0, c[2]! - 1); k <= Math.min(d[2] - 1, c[2]! + 1); k++)
      for (let q = this.head[(i * d[1] + j) * d[2] + k]!; q >= 0; q = this.link[q]!) f(q);
  }
}
export type Chain = Near[];
export const nearOf = (p: Peaks) => new Near(p, FLANK * RADII[2] * spacing(p.level));

function swallowed(chain: Chain, i: number, sure: boolean) {
  const own = chain[chain.length - 1]!.p, R = own.radius[i]!, D = own.born[i]!, soon = own.next[i]!;
  let end = Infinity, by: [number, number] | undefined, flank = FLANK, side: [number, number] | undefined, sideD = 0;
  for (let c = 0; c < chain.length; c++) {
    const { p } = chain[c]!, dx = own.corner[0] - p.corner[0] + own.x[i]!, dy = own.corner[1] - p.corner[1] + own.y[i]!, dz = own.corner[2] - p.corner[2] + own.z[i]!;
    chain[c]!.each(dx, dy, dz, j => {
      if (sure && !p.real[j]) return;
      const Q = p.radius[j]!, Dj = p.born[j]!, ratio = Q / R, equal = ratio < 1.001;
      if (ratio < 0.999 || (equal && Dj >= D)) return;
      const near = equal ? Q * EXCLUDE[p.rung[j] as 0 | 1 | 2] : Q, x = p.x[j]! - dx, y = p.y[j]! - dy, z = p.z[j]! - dz, d2 = x * x + y * y + z * z;
      if (d2 < near * near && Dj < end) { end = Dj; by = [c, j]; }
      if (ratio > 1.2 && ratio < 1.32 && Dj < soon * 1.15) { const d = Math.sqrt(d2) / Q; if (d < flank) { flank = d; side = [c, j]; sideD = Dj; } }
    });
  }
  if (side && soon < end) { end = Math.max(soon, sideD); by = side; }
  return { end, by };
}
export function judge(chain: Chain) {
  const { p } = chain[chain.length - 1]!, lo = -SURE, hi = TILE + SURE;
  for (let i = 0; i < p.count; i++) {
    let inside = true;
    for (let a = 0; a < 3; a++) { const c = p.cell[3 * i + a]!; if (c < lo || c >= hi) inside = false; }
    if (inside && swallowed(chain, i, false).end > p.born[i]! * 1.0001) p.real[i] = 1;
  }
}
export interface Patch { i: number; end: number }
export function patches(chain: Chain): Patch[] {
  const { p } = chain[chain.length - 1]!, out: Patch[] = [];
  for (let i = 0; i < p.count; i++) {
    if (!p.real[i]) continue;
    let inside = true;
    for (let a = 0; a < 3; a++) { const c = p.cell[3 * i + a]!; if (c < 0 || c >= TILE) inside = false; }
    if (inside) out.push({ i, end: swallowed(chain, i, true).end });
  }
  return out;
}
/** Pull on a patch: the mean over its ball, Mpc at growth 1. */
export function pullOn(total: Packed, p: Peaks, i: number, tile: Vec3): Vec3 {
  const b = BALLS[p.rung[i]!]!, n = total.n, o = [0, 1, 2].map(a => p.cell[3 * i + a]! + tile[a]! * TILE - total.lo[a]!) as Vec3, out: Vec3 = [0, 0, 0];
  for (let q = 0; q < b.weight.length; q++) {
    const at = ((o[0] + b.at[3 * q]!) * n + o[1] + b.at[3 * q + 1]!) * n + o[2] + b.at[3 * q + 2]!, w = b.weight[q]!;
    for (let a = 0; a < 3; a++) out[a]! += w * total.data[a + 1]![at]!;
  }
  return out.map((v, a) => v * total.scale[a + 1]!) as Vec3;
}
export const massOfRung = (level: number, rung: number) => defaultCosmology().massSolarIn(RADII[rung as 0 | 1 | 2] * spacing(level));
export { sample };
