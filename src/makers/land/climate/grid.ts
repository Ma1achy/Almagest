import { eastNorth } from '../../../core/physics/frames/stand';
import { broken } from '../../../core/result';
import { PI, QUARTER_PI, asin, atan, atan2, clamp, tan } from '../../../universe/systems/air/climate/math';
import type { Vector3 } from '../../../core/physics/light/sunlight';

const FOUR_OVER_PI = 4 / PI;

// source: equal-angle cubed-sphere chart (photoreal/tools/objects/planet-climate/src/grid.rs)
export function chartDir(face: number, x: number, y: number, n: number): Vector3 {
  const u = tan((x / n * 2 - 1) * QUARTER_PI);
  const v = tan((y / n * 2 - 1) * QUARTER_PI);
  const w = (face & 1) === 1 ? -1 : 1;
  const invR = 1 / Math.sqrt(u * u + v * v + 1);
  if (face < 2) return [w * invR, u * invR, v * invR];
  if (face < 4) return [v * invR, w * invR, u * invR];
  return [u * invR, v * invR, w * invR];
}

// source: inverse equal-angle cubed-sphere mapping (photoreal/tools/objects/planet-climate/src/grid.rs)
export function placeDir(dx: number, dy: number, dz: number, out: [number, number, number]): void {
  const ax = Math.abs(dx), ay = Math.abs(dy), az = Math.abs(dz);
  let k = 2, w = az;
  if (ax >= ay && ax >= az) { k = 0; w = ax; }
  else if (ay >= az) { k = 1; w = ay; }
  const invW = 1 / Math.max(w, 1e-20);
  const comp = k === 0 ? dx : k === 1 ? dy : dz;
  const u = (k === 0 ? dy : k === 1 ? dz : dx) * invW;
  const v = (k === 0 ? dz : k === 1 ? dx : dy) * invW;
  out[0] = 2 * k + (comp < 0 ? 1 : 0);
  out[1] = (atan(u) * FOUR_OVER_PI + 1) * 0.5;
  out[2] = (atan(v) * FOUR_OVER_PI + 1) * 0.5;
}

const EDGE_SPEC: readonly (readonly [number, number, number, number])[] = [
  [-1, 0, 0, 3],
  [1, 0, 1, 2],
  [0, -1, 0, 1],
  [0, 1, 3, 2],
];

const _p: [number, number, number] = [0, 0, 0];

const _near = new Int32Array(4);
const _share = new Float64Array(4);

export function interpolateCell(field: Float32Array, cells: Int32Array, weights: Float64Array, offset: number): number {
  return field[cells[offset]!]! * weights[offset]! + field[cells[offset + 1]!]! * weights[offset + 1]!
    + field[cells[offset + 2]!]! * weights[offset + 2]! + field[cells[offset + 3]!]! * weights[offset + 3]!;
}

export class ClimateGrid {
  readonly n: number;
  readonly c: number;
  readonly dir: Float32Array;
  readonly area: Float32Array;
  readonly lat: Float32Array;
  readonly lon: Float32Array;
  readonly eastVec: Float32Array;
  readonly northVec: Float32Array;
  readonly nb: Int32Array;
  readonly el: Float32Array;
  readonly geo: Float32Array;
  readonly nrm: Float32Array;
  private readonly gradW: Float32Array;
  private readonly skewV: Float32Array;
  private readonly gradScratch: Float32Array;
  private readonly blurScratchA: Float32Array;
  private readonly blurScratchB: Float32Array;

  constructor(n: number) {
    this.n = n;
    const n2 = n * n, c = 6 * n2;
    this.c = c;
    const dir = new Float32Array(3 * c);
    const area = new Float32Array(c);
    const lat = new Float32Array(c);
    const lon = new Float32Array(c);
    const eastVec = new Float32Array(3 * c);
    const northVec = new Float32Array(3 * c);
    const nb = new Int32Array(4 * c);
    const el = new Float32Array(4 * c);
    const geo = new Float32Array(4 * c);
    const nrm = new Float32Array(12 * c);
    this.dir = dir;
    this.area = area;
    this.lat = lat;
    this.lon = lon;
    this.eastVec = eastVec;
    this.northVec = northVec;
    this.nb = nb;
    this.el = el;
    this.geo = geo;
    this.nrm = nrm;
    this.gradW = new Float32Array(12 * c);
    this.skewV = new Float32Array(12 * c);
    this.gradScratch = new Float32Array(3 * c);
    this.blurScratchA = new Float32Array(c);
    this.blurScratchB = new Float32Array(c);

    const triArea = (a: Vector3, b: Vector3, p: Vector3) => {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = p[0] - a[0], vy = p[1] - a[1], vz = p[2] - a[2];
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
      return 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
    };

    for (let f = 0; f < 6; f++) {
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const i = f * n2 + y * n + x;
          const d = chartDir(f, x + 0.5, y + 0.5, n);
          dir[3 * i] = d[0];
          dir[3 * i + 1] = d[1];
          dir[3 * i + 2] = d[2];
          lat[i] = asin(d[2]);
          lon[i] = atan2(d[1], d[0]);
          const [east, north] = eastNorth(d);
          eastVec.set(east, 3 * i);
          northVec.set(north, 3 * i);

          const k0 = chartDir(f, x, y, n);
          const k1 = chartDir(f, x + 1, y, n);
          const k2 = chartDir(f, x + 1, y + 1, n);
          const k3 = chartDir(f, x, y + 1, n);
          const ks = [k0, k1, k2, k3] as const;
          area[i] = triArea(k0, k1, k2) + triArea(k0, k2, k3);

          for (let q = 0; q < 4; q++) {
            const [dx, dy, aIdx, bIdx] = EDGE_SPEC[q]!;
            const o = chartDir(f, x + 0.5 + dx, y + 0.5 + dy, n);
            nb[4 * i + q] = this.cellOf(o[0], o[1], o[2]);
            const ka = ks[aIdx]!, kb = ks[bIdx]!;
            const ex = kb[0] - ka[0], ey = kb[1] - ka[1], ez = kb[2] - ka[2];
            const mx = ka[0] + kb[0], my = ka[1] + kb[1], mz = ka[2] + kb[2];
            const ml = Math.max(Math.sqrt(mx * mx + my * my + mz * mz), 1e-20);
            const ux = mx / ml, uy = my / ml, uz = mz / ml;
            let wx = ey * uz - ez * uy, wy = ez * ux - ex * uz, wz = ex * uy - ey * ux;
            const wl = Math.max(Math.sqrt(wx * wx + wy * wy + wz * wz), 1e-20);
            wx /= wl; wy /= wl; wz /= wl;
            if (wx * (o[0] - d[0]) + wy * (o[1] - d[1]) + wz * (o[2] - d[2]) < 0) {
              wx = -wx; wy = -wy; wz = -wz;
            }
            el[4 * i + q] = Math.sqrt(ex * ex + ey * ey + ez * ez);
            const no = 12 * i + 3 * q;
            nrm[no] = wx; nrm[no + 1] = wy; nrm[no + 2] = wz;
          }
        }
      }
    }

    let totalArea = 0;
    for (let i = 0; i < c; i++) totalArea += area[i]!;
    const areaScale = (4 * PI) / totalArea;
    for (let i = 0; i < c; i++) area[i] = area[i]! * areaScale;

    for (let i = 0; i < c; i++) {
      const ix = dir[3 * i]!, iy = dir[3 * i + 1]!, iz = dir[3 * i + 2]!;
      for (let q = 0; q < 4; q++) {
        const j = nb[4 * i + q]!;
        const dx = dir[3 * j]! - ix, dy = dir[3 * j + 1]! - iy, dz = dir[3 * j + 2]! - iz;
        geo[4 * i + q] = el[4 * i + q]! / Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz), 1e-20);
      }
    }

    for (let i = 0; i < c; i++) {
      for (let q = 0; q < 4; q++) {
        const j = nb[4 * i + q]!;
        if (j > i) {
          const p = this.back(i, j);
          el[4 * j + p] = el[4 * i + q]!;
          geo[4 * j + p] = geo[4 * i + q]!;
          const noI = 12 * i + 3 * q, noJ = 12 * j + 3 * p;
          nrm[noJ] = -nrm[noI]!;
          nrm[noJ + 1] = -nrm[noI + 1]!;
          nrm[noJ + 2] = -nrm[noI + 2]!;
        }
      }
    }

    const gradW = this.gradW, skewV = this.skewV;
    const uq = [0, 0, 0, 0], vq = [0, 0, 0, 0];
    for (let i = 0; i < c; i++) {
      const dx = dir[3 * i]!, dy = dir[3 * i + 1]!, dz = dir[3 * i + 2]!;
      const no1 = 12 * i + 3;
      let ex = nrm[no1]!, ey = nrm[no1 + 1]!, ez = nrm[no1 + 2]!;
      const ed = ex * dx + ey * dy + ez * dz;
      ex -= ed * dx; ey -= ed * dy; ez -= ed * dz;
      const eLen = Math.max(Math.sqrt(ex * ex + ey * ey + ez * ez), 1e-20);
      ex /= eLen; ey /= eLen; ez /= eLen;
      const fx = dy * ez - dz * ey, fy = dz * ex - dx * ez, fz = dx * ey - dy * ex;

      let xx = 0, xy = 0, yy = 0;
      const o4 = 4 * i;
      for (let q = 0; q < 4; q++) {
        const j = nb[o4 + q]!;
        const px = dir[3 * j]! - dx, py = dir[3 * j + 1]! - dy, pz = dir[3 * j + 2]! - dz;
        const u = px * ex + py * ey + pz * ez;
        const v = px * fx + py * fy + pz * fz;
        uq[q] = u; vq[q] = v;
        xx += u * u; xy += u * v; yy += v * v;
      }
      const det = 1 / Math.max(xx * yy - xy * xy, 1e-20);
      for (let q = 0; q < 4; q++) {
        const gu = (uq[q]! * yy - vq[q]! * xy) * det;
        const gv = (vq[q]! * xx - uq[q]! * xy) * det;
        const go = 12 * i + 3 * q;
        gradW[go] = ex * gu + fx * gv;
        gradW[go + 1] = ey * gu + fy * gv;
        gradW[go + 2] = ez * gu + fz * gv;
      }

      for (let q = 0; q < 4; q++) {
        const j = nb[o4 + q]!;
        const lo = i < j ? i : j, hi = i < j ? j : i, sg = i < j ? 1 : -1;
        let tx = dir[3 * hi]! - dir[3 * lo]!, ty = dir[3 * hi + 1]! - dir[3 * lo + 1]!, tz = dir[3 * hi + 2]! - dir[3 * lo + 2]!;
        const tl = Math.max(Math.sqrt(tx * tx + ty * ty + tz * tz), 1e-20);
        tx /= tl; ty /= tl; tz /= tl;
        const no = 12 * i + 3 * q;
        const factor = sg * 0.5 * el[o4 + q]! / geo[o4 + q]!;
        skewV[no] = factor * (nrm[no]! * sg - tx);
        skewV[no + 1] = factor * (nrm[no + 1]! * sg - ty);
        skewV[no + 2] = factor * (nrm[no + 2]! * sg - tz);
      }
    }
  }

  back(i: number, j: number): number {
    const o = 4 * j;
    for (let q = 0; q < 4; q++) if (this.nb[o + q] === i) return q;
    return broken(`two cells of a climate grid know each other, ${i} and ${j}`);
  }

  cellOf(dx: number, dy: number, dz: number): number {
    placeDir(dx, dy, dz, _p);
    const n = this.n;
    const u = Math.min(n - 1, Math.max(0, Math.floor(_p[1] * n)));
    const v = Math.min(n - 1, Math.max(0, Math.floor(_p[2] * n)));
    return _p[0] * n * n + v * n + u;
  }

  private over(f: number, a: number, b: number): number {
    const n = this.n;
    const ox = a < 0 || a >= n, oy = b < 0 || b >= n;
    if (!ox && !oy) return f * n * n + b * n + a;
    const a1 = clamp(a, 0, n - 1), b1 = clamp(b, 0, n - 1);
    const cell = f * n * n + b1 * n + a1;
    if (ox) return this.nb[4 * cell + (a >= n ? 1 : 0)]!;
    if (oy) return this.nb[4 * cell + 2 + (b >= n ? 1 : 0)]!;
    return cell;
  }

  four(dx: number, dy: number, dz: number, idx: Int32Array, w: Float32Array | Float64Array, offset = 0): void {
    const n = this.n;
    placeDir(dx, dy, dz, _p);
    const f = _p[0];
    const x = _p[1] * n - 0.5, y = _p[2] * n - 0.5;
    const i = Math.floor(x), j = Math.floor(y);
    const px = x - i, py = y - j;
    idx[offset] = this.over(f, i, j);
    idx[offset + 1] = this.over(f, i + 1, j);
    idx[offset + 2] = this.over(f, i, j + 1);
    idx[offset + 3] = this.over(f, i + 1, j + 1);
    w[offset] = (1 - px) * (1 - py);
    w[offset + 1] = px * (1 - py);
    w[offset + 2] = (1 - px) * py;
    w[offset + 3] = px * py;
  }

  read(field: Float32Array, dx: number, dy: number, dz: number): number {
    this.four(dx, dy, dz, _near, _share);
    return interpolateCell(field, _near, _share, 0);
  }

  // source: least-squares tangent-plane gradient across 4 neighbours (photoreal/tools/objects/planet-climate/src/grid.rs)
  gradAt(a: Float32Array, i: number, out: Float32Array, outOffset: number): void {
    const nb = this.nb, gw = this.gradW;
    const ai = a[i]!, o4 = 4 * i, g0 = 12 * i;
    const d0 = a[nb[o4]!]! - ai;
    const d1 = a[nb[o4 + 1]!]! - ai;
    const d2 = a[nb[o4 + 2]!]! - ai;
    const d3 = a[nb[o4 + 3]!]! - ai;
    out[outOffset] = d0 * gw[g0]! + d1 * gw[g0 + 3]! + d2 * gw[g0 + 6]! + d3 * gw[g0 + 9]!;
    out[outOffset + 1] = d0 * gw[g0 + 1]! + d1 * gw[g0 + 4]! + d2 * gw[g0 + 7]! + d3 * gw[g0 + 10]!;
    out[outOffset + 2] = d0 * gw[g0 + 2]! + d1 * gw[g0 + 5]! + d2 * gw[g0 + 8]! + d3 * gw[g0 + 11]!;
  }

  // source: non-orthogonal edge flux correction preserving exact conservation (photoreal/tools/objects/planet-climate/src/grid.rs)
  skewInto(a: Float32Array, w: Float32Array, out: Float32Array): void {
    const c = this.c, nb = this.nb, gw = this.gradW, sv = this.skewV;
    const g = this.gradScratch;
    for (let i = 0; i < c; i++) {
      const ai = a[i]!, o4 = 4 * i, g0 = 12 * i, o3 = 3 * i;
      const d0 = a[nb[o4]!]! - ai;
      const d1 = a[nb[o4 + 1]!]! - ai;
      const d2 = a[nb[o4 + 2]!]! - ai;
      const d3 = a[nb[o4 + 3]!]! - ai;
      g[o3] = d0 * gw[g0]! + d1 * gw[g0 + 3]! + d2 * gw[g0 + 6]! + d3 * gw[g0 + 9]!;
      g[o3 + 1] = d0 * gw[g0 + 1]! + d1 * gw[g0 + 4]! + d2 * gw[g0 + 7]! + d3 * gw[g0 + 10]!;
      g[o3 + 2] = d0 * gw[g0 + 2]! + d1 * gw[g0 + 5]! + d2 * gw[g0 + 8]! + d3 * gw[g0 + 11]!;
    }
    for (let i = 0; i < c; i++) {
      let s = 0;
      const o4 = 4 * i, i3 = 3 * i;
      const gix = g[i3]!, giy = g[i3 + 1]!, giz = g[i3 + 2]!;
      for (let q = 0; q < 4; q++) {
        const j3 = 3 * nb[o4 + q]!;
        const no = 12 * i + 3 * q;
        s += w[o4 + q]! * (
          (gix + g[j3]!) * sv[no]! +
          (giy + g[j3 + 1]!) * sv[no + 1]! +
          (giz + g[j3 + 2]!) * sv[no + 2]!
        );
      }
      out[i] = s;
    }
  }

  blur(a: Float32Array, rounds: number, out: Float32Array = new Float32Array(this.c)): Float32Array {
    const c = this.c, nb = this.nb;
    let src = this.blurScratchA, dst = this.blurScratchB;
    src.set(a);
    for (let r = 0; r < rounds; r++) {
      for (let i = 0; i < c; i++) {
        const o = 4 * i;
        dst[i] = 0.4 * src[i]! + 0.15 * (src[nb[o]!]! + src[nb[o + 1]!]! + src[nb[o + 2]!]! + src[nb[o + 3]!]!);
      }
      const tmp = src; src = dst; dst = tmp;
    }
    out.set(src);
    return out;
  }

  wide(a: Float32Array, rounds: number, out: Float32Array = new Float32Array(this.c)): Float32Array {
    if (rounds < 32 || this.n < 64) return this.blur(a, rounds, out);
    const m = this.n >> 2;
    const q = gridOf(m);
    const n = this.n, n2 = n * n, m2 = m * m;
    const sum = new Float32Array(q.c), weight = new Float32Array(q.c);
    for (let i = 0; i < this.c; i++) {
      const f = Math.floor(i / n2), rem = i - f * n2, y = Math.floor(rem / n), x = rem - y * n;
      const k = f * m2 + (y >> 2) * m + (x >> 2);
      const ar = this.area[i]!;
      sum[k] = sum[k]! + a[i]! * ar;
      weight[k] = weight[k]! + ar;
    }
    for (let i = 0; i < q.c; i++) sum[i] = sum[i]! / Math.max(weight[i]!, 1e-20);
    const blurred = q.blur(sum, Math.max(1, rounds >> 4));
    for (let i = 0; i < this.c; i++) {
      out[i] = q.read(blurred, this.dir[3 * i]!, this.dir[3 * i + 1]!, this.dir[3 * i + 2]!);
    }
    return out;
  }

  mean(a: Float32Array): number {
    let s = 0;
    for (let i = 0; i < this.c; i++) s += a[i]! * this.area[i]!;
    return s / (4 * PI);
  }
}

const gridCache = new Map<number, ClimateGrid>();

export function gridOf(n: number): ClimateGrid {
  let g = gridCache.get(n);
  if (!g) {
    g = new ClimateGrid(n);
    gridCache.set(n, g);
  }
  return g;
}
