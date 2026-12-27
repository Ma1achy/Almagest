import { broken } from '../../../core/result';
import { PI, QUARTER_PI, asin, atan, atan2, clamp, tan } from './math';
import type { Vector3 } from '../../../core/light/sunlight';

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
          const rHoriz = Math.sqrt(d[0] * d[0] + d[1] * d[1]);
          const ex = rHoriz < 1e-6 ? 0 : -d[1] / rHoriz;
          const ey = rHoriz < 1e-6 ? 1 : d[0] / rHoriz;
          eastVec[3 * i] = ex; eastVec[3 * i + 1] = ey; eastVec[3 * i + 2] = 0;
          northVec[3 * i] = -d[2] * ey;
          northVec[3 * i + 1] = d[2] * ex;
          northVec[3 * i + 2] = d[0] * ey - d[1] * ex;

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
    const a1 = clamp(a, 0, n - 1), b1 = clamp(b, 0, n - 1);
    const cell = f * n * n + b1 * n + a1;
    if (ox) return this.nb[4 * cell + (a >= n ? 1 : 0)]!;
    if (oy) return this.nb[4 * cell + 2 + (b >= n ? 1 : 0)]!;
    return cell;
  }

  four(dx: number, dy: number, dz: number, idx: Int32Array, w: Float32Array | Float64Array): void {
    const n = this.n, n2 = n * n;
    placeDir(dx, dy, dz, _p);
    const f = _p[0];
    const x = _p[1] * n - 0.5, y = _p[2] * n - 0.5;
    const i = Math.floor(x), j = Math.floor(y);
    const px = x - i, py = y - j;
    const at = (a: number, b: number) =>
      a >= 0 && b >= 0 && a < n && b < n ? f * n2 + b * n + a : this.over(f, a, b);
    idx[0] = at(i, j);
    idx[1] = at(i + 1, j);
    idx[2] = at(i, j + 1);
    idx[3] = at(i + 1, j + 1);
    w[0] = (1 - px) * (1 - py);
    w[1] = px * (1 - py);
    w[2] = (1 - px) * py;
    w[3] = px * py;
  }

  read(field: Float32Array, dx: number, dy: number, dz: number): number {
    this.four(dx, dy, dz, _near, _share);
    return field[_near[0]!]! * _share[0]! + field[_near[1]!]! * _share[1]! + field[_near[2]!]! * _share[2]! + field[_near[3]!]! * _share[3]!;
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

  blur(a: Float32Array, rounds: number): Float32Array {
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
    return src.slice();
  }

  wide(a: Float32Array, rounds: number): Float32Array {
    if (rounds < 32 || this.n < 64) return this.blur(a, rounds);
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
    const out = new Float32Array(this.c);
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

interface LevelBuffers {
  n: number;
  c: number;
  nb: Int32Array;
  parent: Int32Array;
  dif: Float32Array;
  adv: Float32Array;
  ownIn: Float32Array;
  w: Float32Array;
  own: Float32Array;
  x: Float32Array;
  t: Float32Array;
  r: Float32Array;
  y: Float32Array;
}

// source: deterministic fixed-count geometric multigrid solver (photoreal/tools/objects/planet-climate/src/grid.rs Tower)
export class Tower {
  private readonly levels: LevelBuffers[];

  constructor(grid: ClimateGrid) {
    const levels: LevelBuffers[] = [];
    let n = grid.n;
    let nb: Int32Array = grid.nb;
    for (;;) {
      const c = 6 * n * n;
      const canCoarsen = n > 4 && (n & 1) === 0;
      const parent = new Int32Array(canCoarsen ? c : 0);
      if (canCoarsen) {
        const m = n >> 1, n2 = n * n, m2 = m * m;
        for (let s = 0; s < 6; s++) {
          for (let y = 0; y < n; y++) {
            for (let x = 0; x < n; x++) {
              parent[s * n2 + y * n + x] = s * m2 + (y >> 1) * m + (x >> 1);
            }
          }
        }
      }
      levels.push({
        n,
        c,
        nb,
        parent,
        dif: new Float32Array(4 * c),
        adv: new Float32Array(4 * c),
        ownIn: new Float32Array(c),
        w: new Float32Array(4 * c),
        own: new Float32Array(c),
        x: new Float32Array(c),
        t: new Float32Array(c),
        r: new Float32Array(c),
        y: new Float32Array(c),
      });
      if (!canCoarsen) break;
      const m = n >> 1, n2 = n * n, m2 = m * m;
      const nextNb = new Int32Array(4 * 6 * m2);
      for (let s = 0; s < 6; s++) {
        for (let y = 0; y < m; y++) {
          for (let x = 0; x < m; x++) {
            const k = s * m2 + y * m + x;
            const c00 = s * n2 + (2 * y) * n + 2 * x;
            const c10 = c00 + 1;
            const c01 = c00 + n;
            nextNb[4 * k] = parent[nb[4 * c00]!]!;
            nextNb[4 * k + 1] = parent[nb[4 * c10 + 1]!]!;
            nextNb[4 * k + 2] = parent[nb[4 * c00 + 2]!]!;
            nextNb[4 * k + 3] = parent[nb[4 * c01 + 3]!]!;
          }
        }
      }
      n = m;
      nb = nextNb;
    }
    this.levels = levels;
  }

  prepare(dif: Float32Array, adv: Float32Array, own: Float32Array): void {
    const levels = this.levels;
    const L = levels.length;
    levels[0]!.dif.set(dif);
    levels[0]!.adv.set(adv);
    levels[0]!.ownIn.set(own);

    for (let l = 0; l < L; l++) {
      const lv = levels[l]!;
      const c = lv.c, ld = lv.dif, la = lv.adv, lo = lv.ownIn, lw = lv.w, lOwn = lv.own;
      for (let i = 0; i < c; i++) {
        const o4 = 4 * i;
        const d0 = ld[o4]!, d1 = ld[o4 + 1]!, d2 = ld[o4 + 2]!, d3 = ld[o4 + 3]!;
        lw[o4] = d0 + la[o4]!;
        lw[o4 + 1] = d1 + la[o4 + 1]!;
        lw[o4 + 2] = d2 + la[o4 + 2]!;
        lw[o4 + 3] = d3 + la[o4 + 3]!;
        lOwn[i] = lo[i]! + d0 + d1 + d2 + d3;
      }
      if (l + 1 === L) break;
      const next = levels[l + 1]!;
      const n = lv.n, m = next.n, n2 = n * n, m2 = m * m;
      const d2 = next.dif, a2 = next.adv, o2 = next.ownIn;
      for (let s = 0; s < 6; s++) {
        for (let y = 0; y < m; y++) {
          for (let q = 0; q < m; q++) {
            const k = s * m2 + y * m + q;
            const c00 = s * n2 + (2 * y) * n + 2 * q;
            const c10 = c00 + 1;
            const c01 = c00 + n;
            const c11 = c01 + 1;
            const k4 = 4 * k;
            d2[k4] = 0.5 * (ld[4 * c00]! + ld[4 * c01]!);
            d2[k4 + 1] = 0.5 * (ld[4 * c10 + 1]! + ld[4 * c11 + 1]!);
            d2[k4 + 2] = 0.5 * (ld[4 * c00 + 2]! + ld[4 * c10 + 2]!);
            d2[k4 + 3] = 0.5 * (ld[4 * c01 + 3]! + ld[4 * c11 + 3]!);

            a2[k4] = la[4 * c00]! + la[4 * c01]!;
            a2[k4 + 1] = la[4 * c10 + 1]! + la[4 * c11 + 1]!;
            a2[k4 + 2] = la[4 * c00 + 2]! + la[4 * c10 + 2]!;
            a2[k4 + 3] = la[4 * c01 + 3]! + la[4 * c11 + 3]!;

            const inside =
              la[4 * c00 + 1]! + la[4 * c00 + 3]! +
              la[4 * c10]! + la[4 * c10 + 3]! +
              la[4 * c01 + 1]! + la[4 * c01 + 2]! +
              la[4 * c11]! + la[4 * c11 + 2]!;
            o2[k] = lo[c00]! + lo[c10]! + lo[c01]! + lo[c11]! - inside;
          }
        }
      }
    }
  }

  run(b: Float32Array, x: Float32Array, cycles: number): void {
    for (let cyc = 0; cyc < cycles; cyc++) {
      this.cycle(0, b, x);
    }
  }

  solve(
    dif: Float32Array,
    adv: Float32Array,
    own: Float32Array,
    b: Float32Array,
    x: Float32Array,
    cycles: number,
  ): void {
    this.prepare(dif, adv, own);
    this.run(b, x, cycles);
  }

  private sweep(lv: LevelBuffers, b: Float32Array, x: Float32Array, t: Float32Array): void {
    const c = lv.c, nb = lv.nb, w = lv.w, own = lv.own;
    for (let i = 0; i < c; i++) {
      const o4 = 4 * i;
      const s =
        b[i]! +
        w[o4]! * x[nb[o4]!]! +
        w[o4 + 1]! * x[nb[o4 + 1]!]! +
        w[o4 + 2]! * x[nb[o4 + 2]!]! +
        w[o4 + 3]! * x[nb[o4 + 3]!]!;
      const denom = own[i]! > 1e-20 ? own[i]! : 1e-20;
      t[i] = x[i]! + 0.85 * (s / denom - x[i]!);
    }
  }

  private cycle(l: number, b: Float32Array, x0: Float32Array): void {
    const lv = this.levels[l]!;
    const last = l + 1 === this.levels.length;
    const c = lv.c;
    let x = lv.x, t = lv.t;
    x.set(x0);
    const sweeps = last ? 24 : 2;
    for (let s = 0; s < sweeps; s++) {
      this.sweep(lv, b, x, t);
      const tmp = x; x = t; t = tmp;
    }
    if (!last) {
      const next = this.levels[l + 1]!;
      const r = next.r, y = next.y, parent = lv.parent;
      r.fill(0);
      const nb = lv.nb, w = lv.w, own = lv.own;
      for (let i = 0; i < c; i++) {
        const o4 = 4 * i;
        const e =
          b[i]! - own[i]! * x[i]! +
          w[o4]! * x[nb[o4]!]! +
          w[o4 + 1]! * x[nb[o4 + 1]!]! +
          w[o4 + 2]! * x[nb[o4 + 2]!]! +
          w[o4 + 3]! * x[nb[o4 + 3]!]!;
        const idx = parent[i]!;
        r[idx] = r[idx]! + e;
      }
      y.fill(0);
      this.cycle(l + 1, r, y);
      if (l > 0) this.cycle(l + 1, r, y);
      for (let i = 0; i < c; i++) {
        x[i] = x[i]! + y[parent[i]!]!;
      }
      for (let s = 0; s < 2; s++) {
        this.sweep(lv, b, x, t);
        const tmp = x; x = t; t = tmp;
      }
    }
    x0.set(x);
  }
}

const gridCache = new Map<number, ClimateGrid>();
const towerCache = new Map<number, Tower>();

export function gridOf(n: number): ClimateGrid {
  let g = gridCache.get(n);
  if (!g) {
    g = new ClimateGrid(n);
    gridCache.set(n, g);
  }
  return g;
}

export function towerOf(n: number): Tower {
  let t = towerCache.get(n);
  if (!t) {
    t = new Tower(gridOf(n));
    towerCache.set(n, t);
  }
  return t;
}
