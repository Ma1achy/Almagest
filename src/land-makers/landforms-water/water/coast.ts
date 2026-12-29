// Cliffs, coves, headlands, stacks and the cut platform before them.
// Cause: waves against rock standing above the sea; uneven strength along joints and beds. Any liquid with wind over it.
// The sea works inland as a front whose speed is wave attack over rock strength, so the time each place falls is an arrival time
// (Dijkstra's shortest path). Strong knots are passed on both sides and stay behind as stacks; weak joints open into coves.
import { type Region, blur, clamp, cover, distance, f2, h2, mix, n2, smooth } from '../region.ts';

export interface CoastIn { shore: (x: number, y: number) => number; retreat: number; joint: number; contrast: number; cliff: (x: number, y: number) => number; tide: number; sand: number }   // shore: signed distance of the old shore, m, positive on land; retreat: years x speed, m in ordinary rock
export function strength(X: number, Y: number, q: CoastIn, seed: number): number {
  // blocks between two joint sets, plus broad belts of better and worse rock
  const a = X * 0.92 + Y * 0.39 + 0.25 * q.joint * n2(X / q.joint / 2, Y / q.joint / 2, seed), b = Y * 0.92 - X * 0.39, u = a / q.joint, v = b / (q.joint * 0.62), h = h2(Math.floor(u), Math.floor(v), seed + 1), fu = Math.abs(u - Math.floor(u) - 0.5) * 2, fv = Math.abs(v - Math.floor(v) - 0.5) * 2, gap = Math.max(smooth(0.80, 0.97, fu) * (h2(Math.round(u), 3, seed) & 1), smooth(0.82, 0.97, fv) * (h2(5, Math.round(v), seed) & 1));
  const knot = (h2(Math.floor(u), Math.floor(v), seed + 7) & 255) < 20 ? 1.9 * smooth(1, 0.75, Math.max(fu, fv)) : 0;   // now and then a block without cracks
  return Math.exp(knot + q.contrast * (0.75 * ((h & 255) / 127 - 1) + 0.8 * n2(X / q.joint / 5, Y / q.joint / 5, seed + 2) + 0.35 * n2(X / q.joint * 1.4, Y / q.joint * 1.4, seed + 3)) - 0.8 * gap);
}
/** Arrival time of the sea at every cell, in metres of ordinary rock. */
export function front(r: Region, q: CoastIn): Float32Array {
  const { n, dx } = r, N = n * n, T = new Float32Array(N).fill(1e9), done = new Uint8Array(N), K = new Float32Array(N); let hk = new Float64Array(1 << 16), hv = new Int32Array(1 << 16), m = 0; const push = (k: number, v: number) => { if (m === hk.length) { const a = new Float64Array(m * 2); a.set(hk); hk = a; const b = new Int32Array(m * 2); b.set(hv); hv = b; } let i = m++; while (i) { const p = (i - 1) >> 1; if (hk[p]! <= k) break; hk[i] = hk[p]!; hv[i] = hv[p]!; i = p; } hk[i] = k; hv[i] = v; }, pop = () => { const v = hv[0]!, k = hk[--m]!, w = hv[m]!; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= m) break; if (c + 1 < m && hk[c + 1]! < hk[c]!) c++; if (hk[c]! >= k) break; hk[i] = hk[c]!; hv[i] = hv[c]!; i = c; } hk[i] = k; hv[i] = w; return v; };
  for (let i = 0; i < N; i++) { const X = (i % n + 0.5) * dx, Y = (((i / n) | 0) + 0.5) * dx, s = q.shore(X, Y); if (s <= 0) { T[i] = s; } K[i] = s <= 0 ? 1 : strength(X, Y, q, r.seed); } for (let i = n + 1; i < N - n - 1; i++) if (T[i]! <= 0 && (T[i + 1]! > 1e8 || T[i - 1]! > 1e8 || T[i + n]! > 1e8 || T[i - n]! > 1e8)) push(0, i);
  while (m) { const i = pop(); if (done[i]) continue; done[i] = 1; const x = i % n, y = (i / n) | 0, t = Math.max(T[i]!, 0); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= n || Y >= n) continue; const j = Y * n + X, u = t + dx * Math.hypot(a, b) * K[j]!; if (u < T[j]!) { T[j] = u; push(u, j); } } }
  return T;
}
export function coast(r: Region, q: CoastIn): Float32Array {
  const { n, dx } = r, N = n * n, T = front(r, q), land = (i: number) => T[i]! > q.retreat, inland = distance(i => !land(i), n, dx), out = distance(land, n, dx), sand = cover(r, 'sand'), grass = cover(r, 'grass'), foam = cover(r, 'foam'), deb = cover(r, 'debris'), dark = cover(r, 'dark'), shelter = new Float32Array(N); for (let i = 0; i < N; i++) shelter[i] = land(i) ? 1 : 0; blur(shelter, n, 70 / dx, 2);
  for (let i = 0; i < N; i++) {
    const X = (i % n + 0.5) * dx, Y = (((i / n) | 0) + 0.5) * dx, w = f2(X, Y, 40, 0.5, 0.7, 2 * dx, 21); let z: number;
    if (land(i)) { const c = q.cliff(X, Y), d = inland[i]!, lone = smooth(26, 90, d); z = c * smooth(-0.5, 1, d / (5 + 0.05 * c) + 0.15 * w) * (0.72 + 0.28 * smooth(0, 60, d + 8 * w)) + 0.0 * lone; grass[i] = smooth(7, 16, d + 4 * w); }
    else { const since = q.retreat - Math.max(T[i]!, 0), d = out[i]!, sh = shelter[i]!, beach = q.sand * smooth(0.34, 0.62, sh) * smooth(60, 0, d) * smooth(0, 60, since); z = 1.1 - 0.021 * Math.min(since, 400) - 0.012 * Math.max(0, -Math.min(T[i]!, 0)) + 0.9 * w * smooth(120, 0, d); z = mix(z, 2.6 - 0.055 * (55 - 55 * beach) + 1.0 * beach, smooth(0.05, 0.4, beach)); const rubble = smooth(14, 2, d) * (1 - smooth(0.1, 0.4, beach)); z += 1.8 * rubble * (0.6 + w); sand[i] = Math.max(smooth(0.05, 0.3, beach), smooth(-5, -9, z)); deb[i] = rubble; dark[i] = (1 - sand[i]!) * smooth(2.2, 0.8, z);
      const shoal = smooth(-6.5, -0.5, z), ph = (d + 9 * n2(X / 70, Y / 70, 31) + 5 * n2(X / 24, Y / 24, 32)) / 24, lines = smooth(0.62, 0.95, ph - Math.floor(ph)) * smooth(95, 40, d) * smooth(-0.5, 0.5, n2(X / 38, Y / 38, 33) + 0.4 * n2(X / 11, Y / 11, 34)); foam[i] = clamp(shoal * (0.75 * lines + 0.55 * smooth(14, 0, d)) + 0.5 * smooth(9, 0, d), 0, 1); }
    r.rock[i] = z; r.water[i] = q.tide; r.silt[i] = land(i) ? 0 : 0.02 + 0.05 * smooth(120, 0, out[i]!);
  }
  return T;
}
