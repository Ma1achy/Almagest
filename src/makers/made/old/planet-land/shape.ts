// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/planet-land/shape.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
// What ice, meandering rivers, river mouths and lakes leave on a solved map. Each works on the grid of one map.
import { type V3, hash4, noise, sat, smooth, clamp } from '../planet-surfaces/core.ts';
import { dexp, dpow } from './det.ts';
import type { Solver } from './solve.ts';

/** min over cells q of z(q) + a |x - q|^2, exact and linear in the number of cells (Felzenszwalb and Huttenlocher 2012). */
export function envelope(z: Float64Array, W: number, H: number, a: number, dx: number, dy: number): Float64Array {
  const out = new Float64Array(z.length), N = Math.max(W, H), f = new Float64Array(N), v = new Int32Array(N), t = new Float64Array(N + 1), BIG = 1e15;
  for (let ax = 0; ax < 2; ax++) {
    const n = ax ? W : H, m = ax ? H : W, st = ax ? 1 : W, so = ax ? W : 1, k = a * (ax ? dx * dx : dy * dy), src = ax ? out : z;
    for (let o = 0; o < m; o++) {
      let c = -1; for (let i = 0; i < n; i++) f[i] = src[o * so + i * st]!;
      for (let i = 0; i < n; i++) { if (f[i]! >= BIG) continue; let s = -1e30; while (c >= 0) { const j = v[c]!; s = (f[i]! + k * i * i - f[j]! - k * j * j) / (2 * k * (i - j)); if (s <= t[c]!) c--; else break; } if (c < 0) s = -1e30; v[++c] = i; t[c] = s; }
      if (c < 0) { for (let i = 0; i < n; i++) out[o * so + i * st] = BIG; continue; }
      for (let i = 0, j = 0; i < n; i++) { while (j < c && t[j + 1]! < i) j++; const d = i - v[j]!; out[o * so + i * st] = f[v[j]!]! + k * d * d; }
    }
  }
  return out;
}
/** Distance in m to the nearest marked cell. */
export function distance(on: (i: number) => boolean, W: number, H: number, dx: number, dy: number): Float64Array { const z = new Float64Array(W * H); for (let i = 0; i < z.length; i++) z[i] = on(i) ? 0 : 1e16; const d = envelope(z, W, H, 1, dx, dy); for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(d[i]!); return d; }

export interface Site { W: number; H: number; dx: number; dy: number; cell: number; seed: number; h: Float64Array; place: (i: number) => V3; T0: (i: number) => number; water: Float32Array; ice: Float32Array; fresh: Float32Array; arm: Float32Array; lapse: number; /** place of the map among its neighbours, in cells */ gx: number; gy: number;
  /** cells to ground that a finished neighbour owns */ away: Float32Array;
  /** ice carried, m3 a year: filled for the neighbours' cells, completed by `glaciers`; and what enters from outside */ past: Float64Array; now: Float64Array; icePast: Float64Array; iceNow: Float64Array }

/** Glaciers. Ice gathers above the snow line and melts below it, flowing down the drainage tree. The colder past carves:
 *  the ground becomes the lower envelope of parabolas about every ice stream, so troughs are U-shaped, side valleys
 *  hang and heads widen into bowls. The present climate then lays ice, as the matching envelope from above.
 *  Width 1.25 Q^0.4 and thickness 4 Q^0.25 (Q in m3 a year): OURS, set by the Aletsch glacier. */
export function glaciers(s: Site, S: Solver, cooling: number): void {
  const { W, H, h, dx, dy, cell } = s, n = h.length;
  const flow = (cold: number, Q: Float64Array, more: Float64Array): Float64Array | null => { let any = false; for (let i = 0; i < n; i++) { if (S.f.fix[i] !== 0 && Q[i]! > 0) any = true; else if (!S.f.fix[i]) Q[i] = more[i]!; } for (let k = S.count - 1; k >= 0; k--) { const i = S.order[k]!; if (S.f.fix[i] === 3 && !S.f.fix[S.rec[i]!]) Q[S.rec[i]!]! += Q[i]!; if (S.f.fix[i]) continue; const T = s.T0(i) - cold - s.lapse * h[i]!, b = clamp((-5.5 - T) * 0.55, -9, Math.min(1.4, 0.75 * S.f.run[i]! / cell)); Q[i] = Math.max(0, Q[i]! + cell * b * (b < 0 ? Math.max(1, 1.25 * dpow(Q[i]!, 0.4) / dx) : 1)); if (Q[i]! > 0) { any = true; const r = S.rec[i]!; if (!S.f.fix[r]) Q[r]! += Q[i]!; } } return any ? Q : null; };
  const past = flow(cooling, s.past, s.icePast); if (!past) return; const lo = Math.max(2e4, dpow(1.6 * dx / 1.25, 2.5));
  const run = (Q: Float64Array, up: boolean): Float64Array => {
    let best = new Float64Array(n).fill(up ? -1e15 : 1e15);
    for (let q = lo; q < 1e12; q *= 1.8) {
      const w = 1.25 * dpow(q * 1.35, 0.4), th = 4 * dpow(q * 1.35, 0.25), z = new Float64Array(n); let any = false;
      for (let i = 0; i < n; i++) { const on = Q[i]! >= q && Q[i]! < 1.8 * q; if (on) any = true; const wob = on ? noise((i % W + s.gx) / 40, ((i / W | 0) + s.gy) / 40, 0.5, s.seed + 5) : 0; z[i] = on ? (up ? -(h[i]! + th * 0.8) : S.f.fix[i] ? h[i]! : h[i]! - th * (0.2 + 0.07 * wob)) : 1e16; } if (!any) continue;
      const e = envelope(z, W, H, (up ? 0.8 : 0.95) * th * 4 / (w * w), dx, dy); for (let i = 0; i < n; i++) if (up) best[i] = Math.max(best[i]!, -e[i]!); else best[i] = Math.min(best[i]!, e[i]!);
    } return best;
  };
  const cut = run(past, false); for (let i = 0; i < n; i++) if (cut[i]! < h[i]! && !S.f.fix[i]) h[i] = cut[i]! + (S.base > -1e8 ? Math.max(0, 0.5 - cut[i]!) : 0);
  for (let q = 0; q < 3; q++) { const t = h.slice(); for (let i = W; i < n - W; i++) if (cut[i]! < t[i]! + 30 && !S.f.fix[i]) h[i] = 0.4 * t[i]! + 0.15 * (t[i - 1]! + t[i + 1]! + t[i - W]! + t[i + W]!); }
  const now = flow(0, s.now, s.iceNow); if (now) { const top = run(now, true); for (let i = 0; i < n; i++) s.ice[i] = Math.max(0, top[i]! - h[i]!); for (let q = 0; q < 4; q++) { const t = s.ice.slice(); for (let i = W; i < n - W; i++) if (t[i]! > 0) s.ice[i] = Math.max(0, 0.36 * t[i]! + 0.16 * (Math.max(0, h[i - 1]! + t[i - 1]!) + Math.max(0, h[i + 1]! + t[i + 1]!) + Math.max(0, h[i - W]! + t[i - W]!) + Math.max(0, h[i + W]! + t[i + W]!) - 4 * h[i]!)); } }
  // snow fields: thin cover on gentle ground above the snow line
  for (let i = 0; i < n; i++) { const T = s.T0(i) - s.lapse * h[i]!; if (T < -7) s.ice[i] = Math.max(s.ice[i]!, 25 * smooth(-7, -11, T) * 0); }
}

export const widthOf = (A: number) => 4 * Math.sqrt(A / 3.156e7);                          // m, from m3 a year; PRIOR
interface Path { x: Float64Array; y: Float64Array; z: Float64Array; w: Float64Array; n: number; end: number }
/** Rivers wide enough to draw: paths from the tree, bends grown by the flow, floodplain, bars, cut-off lakes. */
export function rivers(s: Site, S: Solver, wmin: number, wmax: number): void {
  const { W, H, h, dx, dy } = s, n = h.length, { A, rec, f } = S, step = Math.sqrt(dx * dy), Amin = (wmin / 4) ** 2 * 3.156e7, taken = new Uint8Array(n), from = new Int32Array(n).fill(-1);
  for (let k = 0; k < S.count; k++) { const i = S.order[k]!; if (A[i]! < Amin || f.fix[i] && f.fix[i] !== 3) continue; const r = rec[i]!; if (f.fix[r]) continue; if (from[r]! < 0 || A[from[r]!]! < A[i]!) from[r] = i; }
  const mouths: number[] = []; for (let k = 0; k < S.count; k++) { const i = S.order[k]!; if (f.fix[i] || A[i]! < Amin) continue; const r = rec[i]!; if (f.fix[r] || from[r] !== i) mouths.push(i); }
  mouths.sort((a, b) => A[b]! - A[a]! || a - b);
  const sweep = new Float32Array(n).fill(-1), level = new Float64Array(n), wide = new Float32Array(n), paths: Path[] = [];
  for (const m of mouths) {
    const cells: number[] = [rec[m]!]; for (let i = m; i >= 0 && !taken[i] && cells.length < 4000; i = from[i]!) { cells.push(i); taken[i] = 1; } if (cells.length < 6) continue; cells.reverse();
    // cell centres, smoothed three times, then evenly spaced
    let P = cells.map(i => [i % W, (i / W) | 0, Math.max(h[i]!, S.base > -1e8 ? 0 : -1e9), widthOf(A[i]!)] as number[]);
    for (let q = 0; q < 6; q++) P = P.map((p, i) => i === 0 || i === P.length - 1 ? p : p.map((v, k) => k === 2 ? v : 0.25 * P[i - 1]![k]! + 0.5 * v + 0.25 * P[i + 1]![k]!));
    for (let i = P.length - 2; i >= 0; i--) P[i]![2] = Math.max(P[i]![2]!, P[i + 1]![2]!);                      // never uphill
    const w0 = P[P.length >> 1]![3]!, gap = Math.max(0.5 * w0, 0.8 * step) / step; let N: number[][] = [P[0]!], left = gap;
    for (let i = 1; i < P.length; i++) { const a = P[i - 1]!, b = P[i]!, l = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!); let t = left; while (t <= l) { N.push(a.map((v, k) => v + (b[k]! - v) * t / l)); t += gap; } left = t - l; } N.push(P[P.length - 1]!);
    const len = N.length * gap * step, fall = (N[0]![2]! - N[N.length - 1]![2]!) / len;
    const mark = (Q: number[][], t: number) => { for (let i = 0; i < Q.length; i++) { const p = Q[i]!, r = Math.max(p[3]! / 2 / step, 0.55), x0 = Math.max(1, Math.ceil(p[0]! - r)), x1 = Math.min(W - 2, Math.floor(p[0]! + r)), y0 = Math.max(1, Math.ceil(p[1]! - r)), y1 = Math.min(H - 2, Math.floor(p[1]! + r)); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((x - p[0]!) ** 2 + (y - p[1]!) ** 2 <= r * r) { const c = y * W + x; sweep[c] = t; level[c] = p[2]!; wide[c] = p[3]!; } } };
    if (w0 <= wmax && w0 > 1.1 * gap * step * 0.5) {
      // bend growth: curvature drives the bank, and the push is felt downstream (Howard and Knutson 1984)
      const T = 260, memory = 2.2, rate = 0.0; void rate;
      for (let t = 0; t < T; t++) {
        const m = N.length, vx = new Float64Array(m), vy = new Float64Array(m); let run = 0;
        for (let i = 1; i < m - 1; i++) {
          const a = N[Math.max(0, i - 1)]!, b = N[i]!, c = N[Math.min(m - 1, i + 1)]!, ax = b[0]! - a[0]!, ay = b[1]! - a[1]!, cx = c[0]! - b[0]!, cy = c[1]! - b[1]!, la = Math.sqrt(ax * ax + ay * ay) + 1e-9, lc = Math.sqrt(cx * cx + cy * cy) + 1e-9, cr = clamp((ax * cy - ay * cx) / (la * lc) * 2 / (la + lc) * (b[3]! / step), -0.7, 0.7), keep = dexp(-la * step / (memory * 2 * b[3]!)); run = run * keep + cr * (1 - keep);
          const push = 2.5 * run - cr, tx = (cx + ax) / (la + lc), ty = (cy + ay) / (la + lc), flat = 1 / (1 + (Math.abs(a[2]! - c[2]!) / ((la + lc) * step) / 0.0025) ** 2), X = clamp(Math.round(b[0]!), 0, W - 1), Y = clamp(Math.round(b[1]!), 0, H - 1), bank = Math.max(0, h[Y * W + X]! - b[2]!), hold = Math.min(1, Math.min(i, m - 1 - i) / 12) * Math.min(1, Math.min(X, Y, W - 1 - X, H - 1 - Y, s.away[Y * W + X]! - 2) / 14), k = -0.34 * push * (b[3]! / step) * flat * hold / (1 + bank / 35); vx[i] = -ty * k; vy[i] = tx * k;
        }
        for (let i = 1; i < m - 1; i++) { const p = N[i]!; N[i] = [p[0]! + vx[i]! + (t < 3 ? 0.12 * (hash4(i, t, m, s.seed) / 4294967296 - 0.5) : 0), p[1]! + vy[i]! + (t < 3 ? 0.12 * (hash4(i, t, m, s.seed + 1) / 4294967296 - 0.5) : 0), p[2]!, p[3]!]; }
        // keep the spacing; cut necks that touch
        const M: number[][] = [N[0]!]; for (let i = 1; i < N.length; i++) { const a = M[M.length - 1]!, b = N[i]!, l = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!); if (l > 1.7 * gap) M.push(a.map((v, k) => (v + b[k]!) / 2)); if (l > 0.45 * gap || i === N.length - 1) M.push(b); } N = M;
        if (t % 4 === 0) for (let i = 0; i < N.length; i++) { const r = 1.1 * N[i]![3]! / step; for (let j = Math.min(N.length - 1, i + 60); j > i + Math.ceil(4 * r / gap); j--) if ((N[i]![0]! - N[j]![0]!) ** 2 + (N[i]![1]! - N[j]![1]!) ** 2 < r * r) { mark(N.slice(i, j), T + 1000 + t); N.splice(i + 1, j - i - 1); break; } }
        if (t % 6 === 0) { const keepOx = sweep; void keepOx; mark2(N, t); }
        if (N.length > 9000) break;
      }
    }
    function mark2(Q: number[][], t: number) { const old = new Map<number, number>(); void old; mark(Q, t); }
    mark(N, 5000); const p: Path = { x: Float64Array.from(N, q => q[0]!), y: Float64Array.from(N, q => q[1]!), z: Float64Array.from(N, q => q[2]!), w: Float64Array.from(N, q => q[3]!), n: N.length, end: rec[m]! }; paths.push(p); void fall;
  }
  for (let i = 0; i < n; i++) if (!f.fix[i] && !taken[i]) { const c = widthOf(A[i]!) / step; if (c > 0.08) s.water[i] = Math.max(s.water[i]!, Math.min(1, c)); }
  if (!paths.length) return;
  // the belt the channel has worked over becomes a plain just above the water; higher ground is cut back from it
  const z = new Float64Array(n), base = new Float64Array(n); for (let i = 0; i < n; i++) z[i] = sweep[i]! >= 0 ? level[i]! + 1.2 : 1e16;
  const near = envelope(z, W, H, 0.5 / (6 * step), dx, dy); void base;
  for (let i = 0; i < n; i++) {
    if (f.fix[i] && h[i]! <= 0) continue; const t = sweep[i]!;
    if (t < 0) { if (near[i]! < h[i]!) h[i] = near[i]!; continue; }
    const deep = Math.min(6, 0.04 * wide[i]! + 1.2);
    if (t === 5000) { h[i] = level[i]! - deep; s.water[i] = Math.min(1, wide[i]! / step); s.fresh[i] = 0; }
    else if (t > 1000) { h[i] = level[i]! - 0.6; s.water[i] = Math.max(s.water[i]!, 0.85 * smooth(1000, 1260, t) + 0.1); }            // cut-off lakes, filling with age
    else { h[i] = level[i]! + 1.4 + 0.6 * ((t / 6) & 1); s.fresh[i] = Math.max(s.fresh[i]!, 0.9 * smooth(200, 256, t)); }
  }
}

/** New land at river mouths: spreads over the shallowest sea first until the river's share of area is used, then
 *  channels run to the shore along the cheapest paths, which split as they go because all start at the apex. */
export function deltas(s: Site, S: Solver, share: number, amin: number, inflow: Float64Array): void {
  // land drained, not water: silt comes from the ground
  const area = new Float64Array(s.h.length), run = S.f.run; for (let i = 0; i < area.length; i++) area[i] = s.cell + inflow[i]! / Math.max(run[i]!, 1e-9) * s.cell; for (let k = S.count - 1; k >= 0; k--) { const i = S.order[k]!; if (!S.f.fix[i]) area[S.rec[i]!]! += area[i]!; }
  const { W, H, h } = s, n = h.length, { A, rec, f } = S, ends: number[] = [];
  for (let k = 0; k < S.count; k++) { const i = S.order[k]!, r = rec[i]!; if (!f.fix[i] && f.fix[r] && h[r]! <= 0 && area[i]! > amin) ends.push(i); }
  ends.sort((a, b) => area[b]! - area[a]! || a - b);
  for (const m of ends.slice(0, 12)) {
    const x0 = m % W, y0 = (m / W) | 0; if (x0 < 6 || y0 < 6 || x0 > W - 7 || y0 > H - 7) continue;
    const want = Math.min(0.12 * n, share * area[m]! / s.cell * (0.6 + 0.8 * (hash4(x0, y0, 3, s.seed) & 255) / 255)); if (want < 25) continue;
    const cost = new Float64Array(n).fill(1e30), back = new Int32Array(n).fill(-1), seq: number[] = [], heap: [number, number][] = []; cost[m] = 0; heap.push([0, m]);
    const up = (k: number, v: number) => { let i = heap.length; heap.push([k, v]); while (i) { const p = (i - 1) >> 1; if (heap[p]![0] <= k) break; heap[i] = heap[p]!; i = p; } heap[i] = [k, v]; }, pop = () => { const o = heap[0]!, l = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1]![0] < heap[c]![0]) c++; if (heap[c]![0] >= l[0]) break; heap[i] = heap[c]!; i = c; } heap[i] = l; } return o; };
    while (heap.length && seq.length < want) {
      const [k, i] = pop(); if (k > cost[i]!) continue; if (h[i]! <= 0) seq.push(i); const x = i % W, y = (i / W) | 0; if (x < 3 || y < 3 || x > W - 4 || y > H - 4) continue;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const q = (y + b) * W + x + a; if (h[q]! > 4 || s.away[q]! <= 0) continue; const rough = 0.35 + 1.6 * Math.abs(noise((x + a) / 7, (y + b) / 7, 0.5, s.seed + 8)) + 0.7 * (hash4(x + a, y + b, 5, s.seed) & 255) / 255, c = k + Math.sqrt(a * a + b * b) * rough * (1 + Math.max(0, -h[q]!) / 120); if (c < cost[q]!) { cost[q] = c; back[q] = i; up(c, q); } }
    }
    const top = cost[seq[seq.length - 1] ?? m]!; const isle = new Uint8Array(n); for (const i of seq) isle[i] = 1; const old = h.slice();
    for (const i of seq) { const u = cost[i]! / top; h[i] = 0.4 + 2.2 * (1 - u) ** 1.3 + 0.35 * noise(i % W / 5, (i / W | 0) / 5, 0.5, s.seed + 9); s.fresh[i] = 0.25 * smooth(0.75, 1, u); }
    // branches: from shore points spread along the edge
    const shore = seq.filter(i => cost[i]! > 0.82 * top && (!isle[i + 1] && old[i + 1]! <= 0 || !isle[i - 1] && old[i - 1]! <= 0 || !isle[i + W] && old[i + W]! <= 0 || !isle[i - W] && old[i - W]! <= 0)), arms = clamp(Math.round(2.2 * dpow(want, 0.32)), 3, 22), used = new Uint16Array(n);
    for (let a = 0; a < arms && shore.length; a++) { let i = shore[hash4(a, x0, y0, s.seed + 2) % shore.length]!; const st = i; let g = 0; while (i >= 0 && i !== m && g++ < 5000) { used[i]!++; i = back[i]!; } void st; }
    const w = widthOf(A[m]!), st = Math.sqrt(s.cell);
    for (let i = 0; i < n; i++) if (used[i]) { const wi = w * Math.sqrt(used[i]! / arms) * 1.25, r = wi / 2 / st, x = i % W, y = (i / W) | 0, R = Math.max(0, Math.ceil(r - 0.5)); for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if (a * a + b * b <= r * r + 0.2) { const c = (y + b) * W + x + a; if (h[c]! > -20 && isle[c]) { s.arm[c] = 1; h[c] = wi > st ? -Math.min(7, 2 + 0.01 * wi) : 0.25; s.water[c] = Math.max(s.water[c]!, Math.min(1, wi / st)); } } }
  }
}
/** Sea floor near land: beach slope, then a shelf that deepens slowly. */
export function shelf(s: Site): void {
  const { W, H, h } = s; let sea = false; for (let i = 0; i < h.length; i += 7) if (h[i]! <= 0) { sea = true; break; } if (!sea) return;
  const d = distance(i => h[i]! > 0, W, H, s.dx, s.dy); for (let i = 0; i < h.length; i++) if (h[i]! < 0) h[i] = Math.max(h[i]!, -(0.6 + 0.02 * Math.min(d[i]!, 500) + 0.0035 * d[i]!) * Math.max(0.3, 1 + 0.3 * noise((i % W + s.gx) / 11, ((i / W | 0) + s.gy) / 11, 0.5, s.seed + 12)));
}
/** Rivers saw through small dams: from every hollow the way out is lowered until water runs, and its sides fall back.
 *  `keep` (0..1) marks ground young enough, or dry enough, to hold its hollows. */
export function breach(s: Site, S: Solver, keep: (i: number) => number): void {
  const { W, H, h } = s, n = h.length, cut = new Float64Array(n).fill(1e16), off = S.net.off; let any = false;
  for (let k = S.count - 1; k >= 0; k--) {
    const i = S.order[k]!; if (S.f.fix[i]) continue; const deep = S.fill[i]! - h[i]!; if (deep < 0.05 || deep > 260) continue; let low = true; for (let q = 0; q < 8; q++) if (h[i + off[q]!]! < h[i]!) { low = false; break; } if (!low || keep(i) > 0.5) continue;
    let z = h[i]!, r = S.rec[i]!, g = 0; while (g++ < 20000 && !S.f.fix[r] && h[r]! >= z) { z -= 1e-4; h[r] = z; cut[r] = z; any = true; r = S.rec[r]!; } if (S.f.fix[r] && h[r]! > z) { /* the outlet itself stands higher: back up to it */ }
  }
  if (!any) return; const st = Math.sqrt(s.cell), e = envelope(cut, W, H, 0.35 / (5 * st), s.dx, s.dy); for (let i = 0; i < n; i++) if (!S.f.fix[i] && e[i]! < h[i]!) h[i] = e[i]!;
}
/** Standing water where the solved ground still has hollows. Dry climates leave a salt flat instead. */
export function lakes(s: Site, S: Solver, wet: (i: number) => number): void {
  for (let i = 0; i < s.h.length; i++) { if (S.f.fix[i]) continue; const d = S.fill[i]! - s.h[i]!; if (d < 2.5) { if (d > 0) s.h[i] = S.fill[i]!; } else { const w = wet(i); if (w > 0.4) s.water[i] = 1; else { s.h[i] = s.h[i]! + d * 0.9; s.fresh[i] = 0.8; } } }
}
/** Slope of loose stone at rest: about 35 degrees (SEARCH). */ const TALUS = 0.68;
/** Scree. Rock that falls from a cliff runs down the chutes water has cut and heaps up where they end, as cones that lean against the wall and
 *  grow into each other. Every chute's foot is lifted by what its cliff has shed; the ground becomes the highest of all cones standing on those feet. */
export function scree(s: Site, S: Solver): void {
  const { W, H, h } = s, n = h.length, st = Math.sqrt(s.cell), cliff = new Float64Array(n), z = new Float64Array(n).fill(-1e9); let any = false;
  for (let k = S.count - 1; k >= 0; k--) {
    const i = S.order[k]!; if (S.f.fix[i]) continue; const r = S.rec[i]!, steep = (h[i]! - h[r]!) / S.len[i]!; if (steep > 0.95) cliff[i]! += s.cell; if (cliff[i]! <= 0) continue;
    if (steep > 0.6) { if (!S.f.fix[r]) cliff[r]! += cliff[i]!; continue; }
    if (cliff[i]! > 900 && S.A[i]! < 2.5e6 && s.water[i]! < 0.2 && s.ice[i]! < 1) { const frost = smooth(9, 0, s.T0(i) - s.lapse * h[i]!); z[i] = h[i]! + (0.2 + 0.8 * frost) * Math.min(26, 0.17 * Math.sqrt(cliff[i]!)); any = true; }      // frost is what breaks cliffs up; under warm wet hills little gathers
  }
  // a neighbour's cone goes on into this map from the join
  for (let i = 0; i < n; i++) if (S.f.fix[i] && s.fresh[i]! > 0.3) { z[i] = h[i]! + s.ice[i]!; any = true; }
  if (!any) return; const drop = new Float64Array(n), ax = TALUS * st, di = ax * Math.SQRT2, kn = ax * Math.sqrt(5); for (let i = 0; i < n; i++) drop[i] = 1 + 0.07 * noise((i % W + s.gx) * st / 90, ((i / W | 0) + s.gy) * st / 90, 0.5, s.seed + 21);
  // two sweeps with sixteen neighbours: distances right to 3 %, so cones are round
  const N: [number, number, number][] = [[-1, 0, ax], [0, -1, ax], [-1, -1, di], [1, -1, di], [-2, -1, kn], [-1, -2, kn], [1, -2, kn], [2, -1, kn]];
  for (const g of [1, -1]) for (let q = 0; q < n; q++) { const i = g > 0 ? q : n - 1 - q, x = i % W, y = (i / W) | 0; if (x < 2 || y < 2 || x > W - 3 || y > H - 3) continue; let v = z[i]!; for (const [a, b, d] of N) { const t = z[i + g * (b * W + a)]! - d * drop[i]!; if (t > v) v = t; } z[i] = v; }
  // The heap thins to nothing on ground too steep to hold it, and is never thicker than its cliff can fill; over the edge of a glacier it runs on as cover on the ice.
  // Steepness is taken over some 30 m: a slope, not a gully's side.
  const e = h.slice(); for (let q = 0; q < 3; q++) { const t = e.slice(); for (let i = W + 1; i < n - W - 1; i++) e[i] = 0.25 * t[i]! + 0.125 * (t[i - 1]! + t[i + 1]! + t[i - W]! + t[i + W]!) + 0.0625 * (t[i - W - 1]! + t[i - W + 1]! + t[i + W - 1]! + t[i + W + 1]!); }
  const rest = new Float32Array(n); for (let i = W + 1; i < n - W - 1; i++) rest[i] = smooth(1.7, 1.0, Math.hypot(e[i + 1]! - e[i - 1]!, e[i + W]! - e[i - W]!) / (2 * st));
  for (let i = 0; i < n; i++) { if (S.f.fix[i]) continue; const over = z[i]! - h[i]! - s.ice[i]!; if (over <= 0.05) continue; const up = 80 * (1 - Math.exp(-over / 80)) * rest[i]! * (1 - sat(s.water[i]!)); h[i] = h[i]! + up; s.fresh[i] = Math.max(s.fresh[i]!, 0.9 * smooth(0.3, 2.5, up)); }
}
void sat;
