// source: cloud/alien-lands acf744467 makers/life/alien/island-ecology/net.ts
import { Mesh, type Vector3, unit } from '../../../life/flora/kit';

export type Solid = (x: number, y: number, z: number) => number;

export interface Net {
  lo: Vector3;
  hi: Vector3;
  cell: number;
  steep?: number;
  rough?: number;
  mat: number | ((p: Vector3, n: Vector3) => number);
  tone?: (p: Vector3, n: Vector3) => Vector3;
  open?: (p: Vector3, n: Vector3) => number;
  uv?: (p: Vector3) => [number, number];
  part?: [number, number];
}

export function net(f: Solid, o: Net, M = new Mesh()): Mesh {
  const c = o.cell;
  const B = 4;
  const N = [0, 1, 2].map(a => Math.ceil((o.hi[a]! - o.lo[a]!) / c / B) * B) as Vector3;
  const [nx, ny, nz] = N;
  const sx = nx + 1;
  const sy = ny + 1;
  const val = new Float32Array(sx * sy * (nz + 1)).fill(NaN);
  const [x0, y0, z0] = o.lo;
  const get = (i: number, j: number, k: number): number => {
    const q = (k * sy + j) * sx + i;
    let v = val[q]!;
    if (v !== v) {
      v = f(x0 + i * c, y0 + j * c, z0 + k * c);
      val[q] = v;
    }
    return v;
  };
  const reach = (o.steep ?? 1.6) * c * B * 0.87 + (o.rough ?? 0);
  const reach4 = (o.steep ?? 1.6) * c * B * 4 * 0.87 + (o.rough ?? 0);
  const live: number[] = [];
  const [pk, pn] = o.part ?? [0, 1];
  let turn = 0;
  for (let K = 0; K < nz; K += 4 * B) {
    for (let J = 0; J < ny; J += 4 * B) {
      for (let I = 0; I < nx; I += 4 * B) {
        if (turn++ % pn !== pk) continue;
        if (Math.abs(f(x0 + (I + 2 * B) * c, y0 + (J + 2 * B) * c, z0 + (K + 2 * B) * c)) > reach4) continue;
        for (let k = K; k < Math.min(nz, K + 4 * B); k += B) {
          for (let j = J; j < Math.min(ny, J + 4 * B); j += B) {
            for (let i = I; i < Math.min(nx, I + 4 * B); i += B) {
              if (Math.abs(get(i + B / 2, j + B / 2, k + B / 2)) <= reach) live.push(i, j, k);
            }
          }
        }
      }
    }
  }
  const id = new Map<number, number>();
  const pos: Vector3[] = [];
  const nrm: Vector3[] = [];
  const E = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
  const v = new Float64Array(8);
  const vert = (i: number, j: number, k: number): number => {
    const key = (k * sy + j) * sx + i;
    const was = id.get(key);
    if (was !== undefined) return was;
    for (let q = 0; q < 8; q++) v[q] = get(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2));
    let x = 0, y = 0, z = 0, n = 0;
    for (let e = 0; e < 24; e += 2) {
      const a = E[e]!;
      const b = E[e + 1]!;
      const p = v[a]!;
      const q = v[b]!;
      if (p > 0 === q > 0) continue;
      const t = p / (p - q);
      x += (a & 1) + ((b & 1) - (a & 1)) * t;
      y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t;
      z += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
      n++;
    }
    if (!n) {
      x = y = z = 0.5;
      n = 1;
    }
    x /= n;
    y /= n;
    z /= n;
    pos.push([x0 + (i + x) * c, y0 + (j + y) * c, z0 + (k + z) * c]);
    const L = (a: number, b: number, t: number) => a + (b - a) * t;
    const gx = L(L(v[1]! - v[0]!, v[3]! - v[2]!, y), L(v[5]! - v[4]!, v[7]! - v[6]!, y), z);
    const gy = L(L(v[2]! - v[0]!, v[3]! - v[1]!, x), L(v[6]! - v[4]!, v[7]! - v[5]!, x), z);
    const gz = L(L(v[4]! - v[0]!, v[5]! - v[1]!, x), L(v[6]! - v[2]!, v[7]! - v[3]!, x), y);
    nrm.push(unit([-gx, -gy, -gz]));
    id.set(key, pos.length - 1);
    return pos.length - 1;
  };
  const quad: number[] = [];
  const U = [[0, 1, 0], [0, 0, 1], [1, 0, 0]] as const;
  const W = [[0, 0, 1], [1, 0, 0], [0, 1, 0]] as const;
  const edge = (i: number, j: number, k: number, ax: number) => {
    const a = get(i, j, k);
    const b = get(i + (ax === 0 ? 1 : 0), j + (ax === 1 ? 1 : 0), k + (ax === 2 ? 1 : 0));
    if (a > 0 === b > 0) return;
    const u = U[ax]!;
    const w = W[ax]!;
    if (i - u[0] - w[0] < 0 || j - u[1] - w[1] < 0 || k - u[2] - w[2] < 0) return;
    const q = [
      vert(i, j, k),
      vert(i - u[0], j - u[1], k - u[2]),
      vert(i - u[0] - w[0], j - u[1] - w[1], k - u[2] - w[2]),
      vert(i - w[0], j - w[1], k - w[2]),
    ];
    if (a > 0) quad.push(q[0]!, q[3]!, q[2]!, q[1]!);
    else quad.push(q[0]!, q[1]!, q[2]!, q[3]!);
  };
  for (let b = 0; b < live.length; b += 3) {
    for (let r = 0; r < B; r++) {
      for (let q = 0; q < B; q++) {
        for (let p = 0; p < B; p++) {
          const i = live[b]! + p;
          const j = live[b + 1]! + q;
          const k = live[b + 2]! + r;
          edge(i, j, k, 0);
          edge(i, j, k, 1);
          edge(i, j, k, 2);
        }
      }
    }
  }
  const base = M.nv;
  const mats = new Int32Array(pos.length);
  pos.forEach((p, i) => {
    const n = nrm[i]!;
    const u = o.uv?.(p) ?? [p[0], p[1]];
    M.vert(p, n, u[0], u[1], o.tone?.(p, n) ?? [1, 1, 1], o.open?.(p, n) ?? 1);
    mats[i] = typeof o.mat === 'number' ? o.mat : o.mat(p, n);
  });
  for (let i = 0; i < quad.length; i += 4) {
    const [a, b, d, e] = [quad[i]!, quad[i + 1]!, quad[i + 2]!, quad[i + 3]!];
    const m = mats[a]!;
    M.tri(base + a, base + b, base + d, m);
    M.tri(base + a, base + d, base + e, m);
  }
  return M;
}
