// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/planet-land/solve.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
// Uplift against rivers, soil creep and failing slopes, on any 8-neighbour grid.
//
//   dh/dt = U + G Um - K A^m S + kappa lap(h),     S <= limit
//
// A: water gathered upstream (area times runoff). U: uplift. Um: mean uplift upstream, which at balance is the
// sediment the river carries per unit area; G is the deposition coefficient of Davy and Lague / Yuan et al. 2019.
// Units: K is 1 for ordinary rock, so U is the channel steepness ksn that the ground would reach, in m^(2m).
// Order of work follows Braun and Willett 2013: one pass up the drainage tree, implicit in time. The order itself
// comes from the flood (Barnes et al. 2014), so basins, lakes and receivers fall out of the same pass.
import { dpow } from './det.ts';

export const M = 0.45;
/** Failing slopes ease a little as water gathers (debris flows), which flutes them: exponent on gathered area over 1000 m2. OURS. */
const HOLLOW = -0.09;
export interface Net { n: number; off: Int32Array; table: Int32Array | null; dist: Float32Array; distAt: Float32Array | null; W: number }
/** Regular grid; dist: metres to the eight neighbours in the order of `off`. The outer frame must be marked as outlet. */
export function regular(W: number, H: number, metric: (i: number, j: number) => number): Net {
  const D = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  return { n: W * H, W, off: Int32Array.from(D, d => d[0]! + W * d[1]!), table: null, dist: Float32Array.from(D, d => metric(d[0]!, d[1]!)), distAt: null };
}

/** Heap of cells by height; ties broken by index, so the order never depends on the machine. */
class Heap {
  k: Float64Array; v: Int32Array; n = 0; /** key of the last cell taken */ key = 0;
  constructor(n: number) { this.k = new Float64Array(n + 1); this.v = new Int32Array(n + 1); }
  push(key: number, val: number) {
    const k = this.k, v = this.v; let i = this.n++;
    while (i > 0) { const p = (i - 1) >> 1; if (k[p]! < key || (k[p] === key && v[p]! < val)) break; k[i] = k[p]!; v[i] = v[p]!; i = p; }
    k[i] = key; v[i] = val;
  }
  pop(): number {
    const k = this.k, v = this.v, out = v[0]!; this.key = k[0]!; const n = --this.n, key = k[n]!, val = v[n]!; let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && (k[c + 1]! < k[c]! || (k[c + 1] === k[c] && v[c + 1]! < v[c]!))) c++; if (k[c]! > key || (k[c] === key && v[c]! > val)) break; k[i] = k[c]!; v[i] = v[c]!; i = c; }
    k[i] = key; v[i] = val; return out;
  }
}

export interface Fields {
  h: Float64Array;
  U: Float32Array;              // uplift, as channel steepness
  K: Float32Array;              // softness of the rock, 1 = ordinary
  run: Float32Array;            // water shed per cell: cell area times runoff (1 = 1 m a year)
  kappa: Float32Array | null;   // soil creep over softness, m^(2m+1)
  limit: Float32Array;          // steepest slope that holds
  fix: Uint8Array;              // 1: outlet or sea, held as it is. 2: wall, no water crosses (the outer frame).
                                // 3: ground of a finished neighbour: its height and its way down (`held`) are given, water runs through it
  /** For cells marked 3: the cell each drains to. */ held?: Int32Array | undefined;
  /** Ground on either side of a main divide: water never passes between two different numbers. 0: free. */ side?: Int32Array | undefined;
  bed?: ((i: number, h: number) => number) | undefined;   // softness of the bed met at this height, times K
}
export class Solver {
  net: Net; f: Fields; order: Int32Array; pos: Int32Array; rec: Int32Array; len: Float32Array; fill: Float64Array; A: Float64Array; Q: Float64Array; heap: Heap; pit: Int32Array; salt: number; G: number;
  constructor(net: Net, f: Fields, salt = 1, G = 0.6) {
    const n = net.n; this.net = net; this.f = f; this.salt = salt; this.G = G;
    this.order = new Int32Array(n); this.pos = new Int32Array(n); this.rec = new Int32Array(n); this.len = new Float32Array(n); this.fill = new Float64Array(n); this.A = new Float64Array(n); this.Q = new Float64Array(n); this.heap = new Heap(f.side ? 6 * n : n); this.pit = new Int32Array(n);
  }
  count = 0; /** area where channels begin, m2 */ head: Float64Array | null = null;
  /** Water level of the sea, or far below everything. Rivers cut down to it and no further. */ base = -1e9;
  /** Height the crust can hold: uplift dies away toward it. */ roof = 8200;
  /** Flood from the outlets: order, filled height and receiver of every cell. */
  route(): void {
    const { net, order, pos, rec, len, fill, heap, pit, f } = this, { off, table, distAt, dist } = net, h = f.h, fix = f.fix, n = net.n; let c = 0, a = 0, b = 0; heap.n = 0;
    const shut = pos; shut.fill(-2);                         // -2 not seen, -1 seen, >= 0 its place in the order
    for (let i = 0; i < n; i++) if (fix[i] && fix[i] !== 3) { shut[i] = -1; fill[i] = Math.max(h[i]!, this.base); rec[i] = i; }
    for (let i = 0; i < n; i++) if (fix[i] === 1) {
      let edge = false; for (let k = 0; k < 8; k++) { const q = table ? table[i * 8 + k]! : i + off[k]!; if (q >= 0 && q < n && shut[q] === -2) { edge = true; break; } }
      if (edge) heap.push(fill[i]!, i); else { pos[i] = c; order[c++] = i; }
    }
    // a main divide is crossed only where the ground's own way out would drown it deeper than the toll
    const held = f.held, side = f.side, toll = 0.12 * net.dist[0]!;
    while (a < b || heap.n) {
      let i = a < b ? pit[a++]! : heap.pop(); if (i >= n) { i -= n; if (shut[i] !== -2) continue; shut[i] = -1; fill[i] = Math.max(h[i]!, heap.key - toll); }      // over a divide after all
      const z = fill[i]!; if (a === b) a = b = 0; pos[i] = c; order[c++] = i;
      if (!fix[i]) {
        let best = -1e30, r = -1, L = 1, best2 = -1e30, r2 = -1, L2 = 1; const me = side ? side[i]! : 0;
        for (let k = 0; k < 8; k++) {
          const q = table ? table[i * 8 + k]! : i + off[k]!; if (q < 0 || shut[q]! < 0) continue;
          const d = distAt ? distAt[i * 8 + k]! : dist[k]!; let e = Math.imul(i ^ this.salt, 0x9e3779b1) ^ Math.imul(q, 0x85ebca6b); e = Math.imul(e ^ (e >>> 15), 0x2c1b3c6d); e ^= e >>> 13;
          const s = (z - fill[q]!) / d * (0.62 + 0.76 * (e & 255) / 255);       // a little chance hides the grid
          if (me && !fix[q] && side![q]! && side![q] !== me && (z - fill[q]!) / d < 1.15 * f.limit[i]!) {          // steeper than rock can stand, the divide gives way and moves
            if (s > best2) { best2 = s; r2 = q; L2 = d; } } else if (s > best) { best = s; r = q; L = d; }
        }
        if (best <= 0 && best2 > best) { r = r2; L = L2; }
        rec[i] = r; len[i] = L;
      } else if (fix[i] === 3) { rec[i] = held![i]!; len[i] = dist[0]!; }
      for (let k = 0; k < 8; k++) {
        const q = table ? table[i * 8 + k]! : i + off[k]!; if (q < 0 || q >= n || shut[q] !== -2 || fix[q] === 3 && held![q] !== i) continue; if (side && !fix[q] && !fix[i] && side[i] && side[q] && side[q] !== side[i]) { heap.push(Math.max(h[q]!, z + 1e-5) + toll, q + n); continue; }
        shut[q] = -1;
        const hq = h[q]!; if (hq <= z) { fill[q] = z + 1e-5; pit[b++] = q; } else { fill[q] = hq; heap.push(hq, q); }
      }
    }
    this.count = c;
  }
  /** Water and carried sediment, gathered down the tree. `inflow` adds rivers that enter from outside. */
  gather(inflow: Float64Array | null, load: Float64Array | null): void {
    const { A, Q, order, rec, f } = this, U = f.U, run = f.run, fix = f.fix;
    for (let i = 0; i < A.length; i++) { const w = run[i]!; A[i] = w + (inflow ? inflow[i]! : 0); Q[i] = w * U[i]! + (load ? load[i]! : 0); }
    for (let k = this.count - 1; k >= 0; k--) { const i = order[k]!; if (fix[i] && fix[i] !== 3) continue; const r = rec[i]!; A[r]! += A[i]!; Q[r]! += Q[i]!; }
  }
  /** One step of length dt. Below the area where creep wins, water does not cut (channel heads). `silt`: share of a lake filled with sediment. */
  erode(dt: number, silt = 0.3): void {
    if (!this.head && this.f.kappa) { const k = this.f.kappa, K = this.f.K; this.head = Float64Array.from(k, (v, i) => 0.25 * dpow(v / K[i]!, 1.0526)); }
    const { f, order, rec, len, fill, A, Q, G } = this, { h, U, K, limit, fix, bed, kappa } = f, wd = this.net.W, cell = 1 / (this.net.dist[0]! * this.net.dist[2]!);
    for (let k = 0; k < this.count; k++) {
      const i = order[k]!; if (fix[i]) continue;
      const r = rec[i]!, L = len[i]!, z = h[i]!, level = fill[i]!, hr = h[r]! > fill[r]! ? h[r]! : fill[r]!;
      const lift = z <= 0 ? 1 : Math.max(0, 1 - (z / this.roof) * (z / this.roof)), zu = z + dt * U[i]! * lift;
      if (level > zu + 0.01) { h[i] = zu + (level - zu) * silt; fill[i] = Math.max(h[i]!, hr, h[i]! > hr ? 0 : level); continue; }
      const a = A[i]!, start = this.head ? this.head[i]! : 0, s = K[i]! * (bed ? bed(i, z) : 1) * dt * dpow(a, M) / L * (a / (a + start)), top = hr + limit[i]! * dpow(1 + A[i]! * 1e-3, HOLLOW) * L;
      // soil creep acts in the same step, or each cut would run ahead of the filling; big channels clear what falls in
      const c = kappa ? 4 * kappa[i]! * dt * cell * (start / (a + start)) : 0;
      let x = (z + dt * lift * (U[i]! + G * Q[i]! / a) + s * hr + (c > 0 ? c * 0.25 * (h[i - 1]! + h[i + 1]! + h[i - wd]! + h[i + wd]!) : 0)) / (1 + s + c);
      if (x > top) x = top; if (x < hr) x = hr + 1e-6; h[i] = x; fill[i] = x;
    }
  }
  /** Rounds what is left of the grid's eight directions on slopes that gather little water; rivers stay. */
  soften(times: number, cells: number): void {
    const { net, f, A } = this, { off } = net, h = f.h, n = net.n, t = new Float64Array(n), lim = cells * f.run[n >> 1]!;
    for (let q = 0; q < times; q++) {
      t.set(h); for (let i = net.W; i < n - net.W; i++) { if (f.fix[i] || A[i]! > lim * 4) continue; const w = A[i]! < lim ? 1 : 1 - (A[i]! - lim) / (3 * lim); let a = 0; for (let k = 0; k < 4; k++) a += 2 * t[i + off[k]!]!; for (let k = 4; k < 8; k++) a += t[i + off[k]!]!; h[i] = t[i]! + w * 0.75 * (a / 12 - t[i]!); }
    }
  }
  /** Soil creep by alternating implicit sweeps; outlets held. Regular grids only. */
  creep(dt: number): void {
    const { net, f } = this, W = net.W, H = net.n / W, h = f.h, kp = f.kappa; if (!kp || net.table) return;
    const c = new Float64Array(Math.max(W, H)), d = new Float64Array(Math.max(W, H));
    for (let ax = 0; ax < 2; ax++) {
      const N = ax ? H : W, O = ax ? W : H, st = ax ? W : 1, so = ax ? 1 : W, dx = net.dist[ax ? 2 : 0]!, q = dt / (dx * dx);
      for (let o = 1; o < O - 1; o++) {
        const b0 = o * so; c[0] = 0; d[0] = h[b0]!;
        for (let i = 1; i < N - 1; i++) { const p = b0 + i * st; if (f.fix[p]) { c[i] = 0; d[i] = h[p]!; continue; } const l = kp[p]! * q, m = 1 / (1 + 2 * l + l * c[i - 1]!); c[i] = -l * m; d[i] = (h[p]! + l * d[i - 1]!) * m; }
        c[N - 1] = 0; d[N - 1] = h[b0 + (N - 1) * st]!;
        for (let i = N - 2; i > 0; i--) { d[i] = d[i]! - c[i]! * d[i + 1]!; h[b0 + i * st] = d[i]!; }
      }
    }
  }
}
