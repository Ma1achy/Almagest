// Valley glaciers and what they leave.
// Cause: more snow than melts above a snow line; ice deforms and slides downhill. Any world: another ice (nitrogen, carbon dioxide),
// gravity and softness change thickness (tau / rho g sin a) and speed, not the shapes.
//  1. Ice flow by the shallow-ice law, D = 2 A (rho g)^3 H^5 S^2 / 5 plus sliding, stepped to balance on a grid of about 100 m,
//     then half that. The ice surface is smooth, so it is carried to the fine map and the fine rock is taken from it.
//  2. Bed wear by sliding speed, deepest under the thickest, fastest ice: U-shaped troughs, steps, hollows, hanging side valleys, bowls.
//  3. Walls above the ice fail back to a steep, frost-shattered slope: sharp ridges and horns.
//  4. Drawn from the flow: crevasses where the ice stretches or shears, icefalls, bands of rubble from each junction, bent bands.
import { type Region, DRY, blur, clamp, cover, distance, f2, n2, smooth, spread } from '../region.ts';
import { double } from '../relief.ts';
import { Solver, regular, type Fields } from '../../planet-land/solve.ts';

export interface GlacierIn { ela: number; grad: number; cap: number; melt: number; carve: number; rounds: number; now: number; soft?: number; years?: number }   // ela: snow line m; grad: balance per m of height, 1/a; cap, melt: most gain and loss, m/a; now: rise of the snow line since the greatest ice; soft: softness, 1 = temperate water ice
export interface Ice { H: Float32Array; u: Float32Array; sx: Float32Array; sy: Float32Array; rub: Float32Array; c: Float64Array; cn: number }
const YEAR = 3.156e7;
/** Shallow ice on m x m cells of d metres, implicit in the surface: yearly steps, each solved by sweeps that hold the surface
 *  at or above the rock (so margins find themselves). Explicit steps would have to be under a day here. H changes in place. */
export function flow(b: Float64Array, H: Float64Array, m: number, d: number, g: number, bal: (s: number, i: number) => number, soft: number, years: number, dt = 1.5): { u: Float64Array; steps: number } {
  const G = 2 * 2.4e-24 * soft * (917 * g) ** 3 / 5 * YEAR, Sl = G * 5 * 1500, N = m * m, d2 = d * d, De = new Float64Array(N), Dn = new Float64Array(N), u = new Float64Array(N), s = new Float64Array(N), s0 = new Float64Array(N), steps = Math.round(years / dt); for (let i = 0; i < N; i++) s[i] = b[i]! + H[i]!;
  for (let t = 0; t < steps; t++) {
    const last = t === steps - 1; for (let e = 0; e < 2; e++) { const o = e ? m : 1, c = e ? 1 : m, D = e ? Dn : De; for (let y = 1; y < m - 1; y++) for (let i = y * m + 1, z = i + m - 2; i < z; i++) { const j = i + o, top = s[i]! > s[j]! ? i : j, h = Math.min((H[i]! + H[j]!) * 0.5 + 0.0, H[top]!); let v = 0; if (h > 0.2) { const sl = s[j]! - s[i]!, r = (s[i + c]! + s[Math.min(N - 1, j + c)]! - s[i - c]! - s[j - c]!) * 0.25, S2 = Math.min((sl * sl + r * r) / d2, 0.35), h3 = h * h * h; v = (G * h3 * h * h + Sl * h3) * S2; if (last) { const k = v / h * Math.sqrt(S2); if (k > u[i]!) u[i] = k; } } D[i] = t ? 0.6 * D[i]! + 0.4 * v : v; } }
    s0.set(s); const k = dt / d2; for (let w = 0; w < 9; w++) for (let p = 0; p < 2; p++) for (let y = 2; y < m - 2; y++) for (let i = y * m + 2 + ((y + p) & 1), z = y * m + m - 2; i < z; i += 2) { const a = De[i]!, c = De[i - 1]!, e = Dn[i]!, f = Dn[i - m]!, sum = a + c + e + f, v = (s0[i]! + dt * bal(s0[i]!, i) + k * (a * s[i + 1]! + c * s[i - 1]! + e * s[i + m]! + f * s[i - m]!)) / (1 + k * sum), n = s[i]! + 1.25 * (v - s[i]!); s[i] = n > b[i]! ? n : b[i]!; }
    for (let i = 0; i < N; i++) H[i] = s[i]! - b[i]!;
  } return { u, steps };
}
const shrink = (a: Float32Array, n: number, k: number) => { const m = n / k, o = new Float64Array(m * m); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) o[((y / k) | 0) * m + ((x / k) | 0)]! += a[y * n + x]! / k / k; return o; };
const grow = (a: Float64Array, m: number, n: number) => { while (m < n) { a = double(a, m); m *= 2; } return a; };
/** Ice in balance on the present rock, from an earlier state if given. */
export function ice(r: Region, q: GlacierIn, ela: number, from?: Ice, years = 90): Ice {
  const { n, dx, rock } = r, N = n * n, k = 2 ** Math.max(0, Math.round(Math.log2(96 / dx))), m0 = n / k; let b = shrink(rock, n, k), H = from && from.cn === m0 ? from.c.slice() : new Float64Array(m0 * m0), m = m0; const steep = (b: Float64Array, m: number, d: number) => { const o = new Float64Array(m * m).fill(1); for (let y = 1; y < m - 1; y++) for (let x = 1; x < m - 1; x++) { const i = y * m + x, s = Math.hypot(b[i + 1]! - b[i - 1]!, b[i + m]! - b[i - m]!) / 2 / d; o[i] = smooth(1.15, 0.7, s); } return o; };
  let hold = steep(b, m, dx * k); const bal = (s: number, i: number) => { const v = clamp((s - ela) * q.grad, -q.melt, q.cap); return v > 0 ? v * hold[i]! : v; }; flow(b, H, m, dx * k, r.g, bal, q.soft ?? 1, from ? years : q.years ?? 350); const c = H.slice();
  if (k > 1) { H = double(H, m); m *= 2; b = shrink(rock, n, k / 2); hold = steep(b, m, dx * k / 2); for (let i = 0; i < m * m; i++) H[i] = Math.max(0, H[i]!); } const o = flow(b, H, m, dx * k / 2, r.g, bal, q.soft ?? 1, 12, 1);
  // the ice surface carried past its edge, so that the fine rock decides where the edge lies
  const S = new Float64Array(m * m), w = new Float64Array(m * m); for (let i = 0; i < m * m; i++) { w[i] = H[i]! > 3 ? 1 : 0; S[i] = b[i]! + H[i]!; } for (let t = 0; t < 3; t++) { const w2 = w.slice(), S2 = S.slice(); for (let y = 1; y < m - 1; y++) for (let x = 1; x < m - 1; x++) { const i = y * m + x; if (w[i]) continue; let a = 0, z = 0; for (const p of [1, -1, m, -m, m + 1, m - 1, -m + 1, -m - 1]) if (w[i + p]) { a++; z += S[i + p]!; } if (a) { w2[i] = 1; S2[i] = z / a - 1; } } w.set(w2); S.set(S2); }
  const F = grow(S, m, n), U = grow(o.u, m, n), W = grow(w, m, n), I: Ice = { H: new Float32Array(N), u: new Float32Array(N), sx: new Float32Array(N), sy: new Float32Array(N), rub: new Float32Array(N), c, cn: m0 }, L = blur(Float32Array.from(F), n, 60 / dx, 2);
  for (let i = 0; i < N; i++) { const h = W[i]! > 0.5 ? F[i]! - rock[i]! : 0, x = i % n, y = (i / n) | 0; I.H[i] = h > 2 ? h : 0; I.rub[i] = x && y && x < n - 1 && y < n - 1 ? Math.hypot(rock[i + 1]! - rock[i - 1]!, rock[i + n]! - rock[i - n]!) / 2 / dx : 0; I.u[i] = Math.max(0, U[i]!); if (!x || !y || x === n - 1 || y === n - 1) continue; const a = L[i - 1]! - L[i + 1]!, c2 = L[i - n]! - L[i + n]!, g = Math.hypot(a, c2) || 1; I.sx[i] = a / g; I.sy[i] = c2 / g; } blur(I.u, n, 40 / dx, 1); blur(I.rub, n, 24 / dx, 1); // faces too steep to hold ice shed it; the edge is ragged, not the coarse grid's
  for (let i = 0; i < N; i++) { const X = (i % n) * dx, Y = ((i / n) | 0) * dx, h = I.H[i]!, thin = 14 * (1 + f2(X, Y, 160, 0.6, 0.6, 2 * dx, 17)); I.H[i] = h > 90 ? h : Math.max(0, h - Math.max(0, thin)) * smooth(1.0, 0.72, I.rub[i]! + (h > 45 ? -0.2 : 0)); I.rub[i] = 0; } blur(I.H, n, 1, 1); return I;
}
export function glaciers(r: Region, q: GlacierIn): Ice {
  const { n, dx, rock } = r, N = n * n; let g: Ice | undefined;
  for (let k = 0; k < q.rounds; k++) { g = ice(r, q, q.ela, g); const e = new Float32Array(N); for (let i = 0; i < N; i++) if (g.H[i]! > 5) e[i] = q.carve * Math.min(g.H[i]! / 160, 1.6) ** 1.3 * (0.4 + 0.6 * smooth(10, 200, g.u[i]!)) / q.rounds; blur(e, n, 40 / dx, 1);
    for (let i = 0; i < N; i++) rock[i]! -= e[i]!;   // then walls above the ice fail back to a steep, frost-shattered slope
    for (let t = 0; t < 14; t++) for (let i = n + 1; i < N - n - 1; i++) { const lim = (g.H[i]! > 5 ? 1.7 : 1.15) * dx, m = Math.min(rock[i - 1]!, rock[i + 1]!, rock[i - n]!, rock[i + n]!); if (rock[i]! - m > lim) rock[i] = m + lim + (rock[i]! - m - lim) * 0.55; } }
  return ice(r, q, q.ela + q.now, g, q.now > 300 ? 600 : 150);
}
/** Ice into the region, with everything the flow draws on it, and moraines beside and before it. */
export function dress(r: Region, q: GlacierIn, g: Ice, old: Float32Array | null): void {
  const { n, dx, rock } = r, N = n * n, { H, u, sx, sy } = g, ela = q.ela + q.now, deb = cover(r, 'debris'), sn = cover(r, 'snow'), ic = cover(r, 'ice'), gr = cover(r, 'gravel'); for (let i = 0; i < N; i++) if (H[i]! < 6) H[i] = 0;
  const edge = distance(i => H[i]! <= 0, n, dx), wall = new Float32Array(N); for (let i = n; i < N - n; i++) if (H[i]! <= 0) { const s = Math.hypot(rock[i + 1]! - rock[i - 1]!, rock[i + n]! - rock[i - n]!) / 2 / dx; wall[i] = smooth(0.7, 1.1, s); }
  // rubble falls from steep walls on the ice edge and rides down the flow: along the sides, and from every junction down the middle. Above the snow line it is buried.
  const load = new Float32Array(N), at = (a: Float32Array, x: number, y: number) => { const i = clamp(x / dx, 1, n - 2.01), j = clamp(y / dx, 1, n - 2.01), p = i | 0, w = j | 0, e = i - p, f = j - w, o = w * n + p; return (a[o]! * (1 - e) + a[o + 1]! * e) * (1 - f) + (a[o + n]! * (1 - e) + a[o + n + 1]! * e) * f; };
  const near = blur(wall.slice(), n, 60 / dx, 1);
  for (let i = 0; i < N; i++) { if (H[i]! <= 0 || edge[i]! > 1.5 * dx || rock[i]! + H[i]! > ela + 120) continue; let x = (i % n) * dx, y = ((i / n) | 0) * dx, m = near[i]!; for (let k = 0; k < 900 && m > 0.02; k++) { const X = Math.round(x / dx), Y = Math.round(y / dx); if (X < 2 || Y < 2 || X > n - 3 || Y > n - 3) break; const o = Y * n + X; if (H[o]! <= 0) break; load[o]! += m; x += at(sx, x, y) * dx; y += at(sy, x, y) * dx; m *= 0.9985; } }
  blur(load, n, 1, 2);
  for (let i = 0; i < N; i++) {
    const X = (i % n) * dx, Y = ((i / n) | 0) * dx, h = H[i]!; if (h <= 0) { if (old && old[i]! > 5) { gr[i] = 0.8 * smooth(0.5, 0.25, Math.hypot(rock[Math.min(N - 1, i + 1)]! - rock[i]!, rock[Math.min(N - 1, i + n)]! - rock[i]!) / dx); } continue; }
    const S = rock[i]! + h, below = ela - S, w = f2(X, Y, 90, 0.35, 0.7, 2 * dx, 41), band = 1 - Math.exp(-Math.max(0, load[i]! - 0.25) * 0.16 * (1 + 0.5 * w)) , side = smooth(70, 12, edge[i]! * (1 + 0.35 * w)), melted = smooth(-60, 260, below), toe = smooth(300, 600, below) * smooth(130, 40, h);
    for (const c of ['forest', 'grass'] as const) if (r.cover[c]) r.cover[c]![i] = 0;
    const rub = clamp(Math.max(band * smooth(0, 200, below), side * melted * 0.6 * smooth(0.1, 0.4, near[i]!), toe * (0.45 + 0.4 * w)), 0, 1); g.rub[i] = rub; deb[i] = rub; ic[i] = 1; sn[i] = smooth(60, -110, below + 90 * w) * (1 - 0.6 * rub);
    // stretching from the change of speed along the flow, shear across it
    const d = 3 * dx, a = sx[i]!, b = sy[i]!, st = (at(u, X + a * d, Y + b * d) - at(u, X - a * d, Y - b * d)) / (2 * d), sh = Math.abs(at(u, X - b * d, Y + a * d) - at(u, X + b * d, Y - a * d)) / (2 * d), open = smooth(0.02, 0.16, st) + 0.6 * smooth(0.12, 0.4, sh) + 0.25 * smooth(70, 20, edge[i]!), c = clamp(open * 1.2, 0, 1) * smooth(18, 50, h);
    r.vx[i] = a; r.vy[i] = b; r.silt[i] = c; // kept for the drawing: way of flow, how broken
    let z = h; z += rub * 7 * (0.6 + 0.5 * w) + 0.9 * w * melted; r.ice[i] = z;
  }
  // walls of rubble left by the greater ice, and one before the present snout
  const moraine = (I: Float32Array, high: number, width: number) => { const out = distance(i => I[i]! > 6, n, dx), inn = distance(i => I[i]! <= 6, n, dx); for (let i = 0; i < N; i++) { if (H[i]! > 0) continue; const X = (i % n) * dx, Y = ((i / n) | 0) * dx, d = I[i]! > 6 ? -inn[i]! : out[i]!, k = Math.exp(-((d / width) ** 2)) * (rock[i]! < ela - 150 ? 1 : 0) * smooth(1.0, 0.55, Math.hypot(rock[Math.min(N - 1, i + 1)]! - rock[i]!, rock[Math.min(N - 1, i + n)]! - rock[i]!) / dx) * (0.65 + 0.5 * n2(X / 230, Y / 230, 8)); if (k > 0.03) { r.soil[i]! += high * k; deb[i] = Math.max(deb[i]!, k * 1.2); } } };
  if (old) moraine(old, 38, 45); moraine(H.slice(), 20, 30);
}
/** Water in closed hollows and along the valley, below the ice. */
export function lakes(r: Region, least: number, silt: number): void {
  const { n, dx } = r, N = n * n, net = regular(n, n, (i, j) => Math.hypot(i, j) * dx), z = new Float64Array(N), f: Fields = { h: z, U: new Float32Array(N), K: new Float32Array(N), run: new Float32Array(N).fill(dx * dx), kappa: null, limit: new Float32Array(N), fix: new Uint8Array(N) }; for (let i = 0; i < N; i++) z[i] = r.rock[i]! + r.soil[i]! + r.ice[i]!; for (let k = 0; k < n; k++) for (const i of [k, (n - 1) * n + k, k * n, k * n + n - 1]) f.fix[i] = 1;
  const s = new Solver(net, f, 5, 0); s.route(); s.gather(null, null); const seen = new Uint8Array(N); for (let i = 0; i < N; i++) { r.A[i] = Math.max(r.A[i]!, 0); if (seen[i] || s.fill[i]! < z[i]! + 1.0 || r.ice[i]! > 0) continue; const q = [i], lv = s.fill[i]!; seen[i] = 1; for (let k = 0; k < q.length; k++) for (const d of [1, -1, n, -n]) { const j = q[k]! + d; if (j < 0 || j >= N || seen[j] || r.ice[j]! > 0 || Math.abs(s.fill[j]! - lv) > 0.4 || s.fill[j]! < z[j]! + 0.02) continue; seen[j] = 1; q.push(j); } if (q.length * dx * dx < least) continue; for (const j of q) { r.water[j] = lv; r.silt[j] = silt; } }
  spread(r, 3);
}
export { DRY };
