// source: Ginelli et al. 2015 flocking, ESTIMATE (numbers)
import { Rand, TAU, clamp, hash4, mix, sat, smooth } from '../plans/kit';
import { Track } from './move';
type Metres = number;
type UnitShare = number;
type MetresPerS = number;
type Radians = number;
type Seconds = number;
export interface Member {
  size: Metres;
  age: UnitShare;
  mother: number;
}
export interface Scare {
  t: Seconds;
  x: Metres;
  y: Metres;
  near: Metres;
}
export interface Field {
  n: Member[];
  seed: number;
  T: Seconds;
  x: Metres;
  y: Metres;
  r: Metres;
  walk: MetresPerS;
  run: MetresPerS;
  scare?: Scare;
  food?: (x: Metres, y: Metres) => UnitShare;
  free?: (x: Metres, y: Metres) => boolean;
  drift?: Radians;
}
export function flock(o: Field): Track[] {
  const N = o.n.length, R = new Rand(o.seed * 91 + 7), dt = 1 / 30, X: number[] = [], Y: number[] = [], A: number[] = [], V = new Array<number>(N).fill(0), G = new Array<number>(N).fill(1), W = new Array<number>(N).fill(0), mode = new Array<number>(N).fill(0)  , until: number[] = [], aim: number[] = [], K = o.n.map(() => new Track(dt)), eaten = new Map<number, number>(), cell = (x: number, y: number) => Math.round(x / 0.7) * 100003 + Math.round(y / 0.7), d0 = o.drift ?? 0; for (let i = 0; i < 5; i++) R.u();
  for (let i = 0; i < N; i++) { const m = o.n[i]!; let k = 0, x = 0, y = 0; do { const a = R.u() * TAU, r = o.r * Math.sqrt(R.u()); if (m.mother >= 0) { x = X[m.mother]! + 1.2 * o.n[m.mother]!.size * Math.cos(a); y = Y[m.mother]! + 1.2 * o.n[m.mother]!.size * Math.sin(a); } else { x = o.x + 1.4 * r * Math.cos(a); y = o.y + r * Math.sin(a); } } while (k++ < 60 && (X.some((q, j) => Math.hypot(q - x, Y[j]! - y) < 0.75 * (m.size + o.n[j]!.size)) || !(o.free?.(x, y) ?? true))); X.push(x); Y.push(y); A.push(d0 + (R.u() - 0.5) * 2.2); until.push(R.u() * 5); aim.push(A[i]!); }
  for (let s = 0; s * dt <= o.T + 0.2; s++) { const t = s * dt; for (let i = 0; i < N; i++) { const m = o.n[i]!, L = m.size, u = () => R.u(); let runs = 0, watch = 0, cx = 0, cy = 0, ax = 0, ay = 0, px = 0, py = 0, c = 0; for (let j = 0; j < N; j++) { if (j === i) continue; const dx = X[j]! - X[i]!, dy = Y[j]! - Y[i]!, d = Math.hypot(dx, dy) || 1e-6, touch = 0.62 * (L + o.n[j]!.size); if (d < touch * 1.6) { const k = (touch * 1.6 - d) / touch; px -= dx / d * k; py -= dy / d * k; } if (d < 14 * L) { c++; cx += dx; cy += dy; ax += Math.cos(A[j]!) * V[j]!; ay += Math.sin(A[j]!) * V[j]!; if (mode[j] === 3) runs += 1 / (1 + d / (4 * L)); if (mode[j] === 2) watch++; } }
      const q = o.scare, seen = q && t > q.t ? Math.hypot(X[i]! - q.x, Y[i]! - q.y) : 1e9; if (mode[i] !== 3 && ((q && seen < q.near * mix(0.7, 1.1, hash4(i, 3, 1, o.seed) / 4294967296)) || runs * 1.6 * dt * 3 > u())) { mode[i] = 3; until[i] = t + 4 + 5 * u(); } else if (t > until[i]!) { const r = u(); if (mode[i] === 0) { mode[i] = r < 0.62 ? 1 : 2; until[i] = t + (mode[i] === 1 ? (0.8 + 2.2 * u()) * Math.sqrt(L) : 1.5 + 3.5 * u()); if (mode[i] === 1) { let best = -1e9; for (let k = 0; k < 9; k++) { const a = A[i]! + (u() - 0.5) * 2.6, x = X[i]! + 2.2 * L * Math.cos(a), y = Y[i]! + 2.2 * L * Math.sin(a), f = (o.food?.(x, y) ?? 1) - 0.6 * (eaten.get(cell(x, y)) ?? 0) + 0.35 * Math.cos(a - d0) + (o.free && !o.free(x, y) ? -9 : 0) - 0.4 * (c ? Math.max(0, Math.hypot(cx / c, cy / c) / (12 * L) - 0.6) * (1 - Math.cos(a - Math.atan2(cy, cx))) : 0); if (f > best) { best = f; aim[i] = a; } } } } else { mode[i] = 0; until[i] = t + (2.5 + 6 * u()) * Math.sqrt(L); } } else if (mode[i] === 0 && watch > 1 && u() < 0.05 * watch * dt) { mode[i] = 2; until[i] = t + 1 + 2 * u(); }
      let want = 0, a = aim[i]!; if (mode[i] === 1) want = o.walk * Math.sqrt(L / Math.max(...o.n.map(z => z.size))) * 0.85; if (mode[i] === 3 && q) { const f = 2.4 / (1 + seen / 30), ex = (X[i]! - q.x) / seen * f + cx / Math.max(1, c) / (9 * L) + 0.5 * ax / (Math.max(1, c) * o.run) + 0.9 * px, ey = (Y[i]! - q.y) / seen * f + cy / Math.max(1, c) / (9 * L) + 0.5 * ay / (Math.max(1, c) * o.run) + 0.9 * py; a = Math.atan2(ey, ex); want = o.run * mix(0.85, 1.05, hash4(i, 9, 1, o.seed) / 4294967296); }
      if (m.mother >= 0) { const dx = X[m.mother]! - X[i]!, dy = Y[m.mother]! - Y[i]!, d = Math.hypot(dx, dy), far = 1.5 * o.n[m.mother]!.size; if (d > far) { a = Math.atan2(dy, dx); want = Math.max(want, Math.min(o.run, V[m.mother]! + 0.8 * (d - far))); if (mode[i] === 0) G[i] = Math.min(G[i]!, 0.4); } }
      if (mode[i] !== 3 && Math.hypot(px, py) > 0.45) { a = Math.atan2(py, px); want = Math.max(want, 0.4 * o.walk); }
      let da = ((a - A[i]! + Math.PI) % TAU + TAU) % TAU - Math.PI; const spin = clamp(da * 2.2, -1, 1) * (mode[i] === 3 ? 2.4 : 0.9) / Math.sqrt(L), go = want * Math.max(0.12, Math.cos(da)); if (want > 0.01 || mode[i] === 3) A[i]! += spin * dt; V[i]! += clamp(go - V[i]!, -2.6 * dt * 1.2, (mode[i] === 3 ? 4.2 : 1.1) * dt); X[i]! += V[i]! * Math.cos(A[i]!) * dt; Y[i]! += V[i]! * Math.sin(A[i]!) * dt; if (o.free && !o.free(X[i]!, Y[i]!)) { X[i]! -= V[i]! * Math.cos(A[i]!) * dt; Y[i]! -= V[i]! * Math.sin(A[i]!) * dt; V[i]! *= 0.8; aim[i] = A[i]! + 2.4; }
      const g = mode[i] === 0 ? 1 : mode[i] === 1 ? 0.55 : 0, w = mode[i] === 2 || mode[i] === 3 ? 1 : 0; G[i]! += clamp(g - G[i]!, -2.0 * dt, 0.9 * dt); W[i]! += clamp(w - W[i]!, -1.0 * dt, 3.2 * dt); if (mode[i] === 0) { const k = cell(X[i]! + 0.6 * L * Math.cos(A[i]!), Y[i]! + 0.6 * L * Math.sin(A[i]!)); eaten.set(k, sat((eaten.get(k) ?? 0) + 0.12 * dt)); } const e = (x: number) => x * x * (3 - 2 * x); K[i]!.add(X[i]!, Y[i]!, A[i]!, V[i]!, e(sat(G[i]!)), e(sat(W[i]!))); } }
  void smooth; return K;
}
/** Food needed a day and room to find it: how many stand on a square kilometre. 10^4.23 M^-.75 with M in grams (Damuth 1981; SEARCH, constant PRIOR), by plant growth against 0.6 kg of carbon a square metre a year. */
export const crowd = (mass: number, growth: number): number => 10 ** 4.23 * (mass * 1000) ** -0.75 * growth / 0.6;
// source: ESTIMATE, flight distance 48 m * (mass/60)^0.25 (m)
export const shy = (mass: number): number => 48 * (mass / 60) ** 0.25;
