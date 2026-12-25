// Meandering river: the centreline moves by the curvature law of Howard and Knutson 1984; the plain is what it leaves behind.
//   lateral speed at s = k [ -R(s) + 2.5 * mean of R upstream, weighted exp(-2 Cf x / D) ],  R = W / radius
// Cause: a loose, vegetated plain, slope under the braiding limit, width from discharge.
import { type Region, Rand, clamp, cover, distance, f2, n2, smooth, spread, blur } from '../region.ts';

export interface Path { x: Float64Array; y: Float64Array; n: number }
export const path = (p: [number, number][]): Path => ({ x: Float64Array.from(p, q => q[0]), y: Float64Array.from(p, q => q[1]), n: p.length });
export function resample(p: Path, step: number): Path {
  const X: number[] = [p.x[0]!], Y: number[] = [p.y[0]!]; let left = step; for (let i = 1; i < p.n; i++) { let x = p.x[i - 1]!, y = p.y[i - 1]!; const ex = p.x[i]!, ey = p.y[i]!; for (;;) { const d = Math.hypot(ex - x, ey - y); if (d < left) { left -= d; break; } x += (ex - x) * left / d; y += (ey - y) * left / d; X.push(x); Y.push(y); left = step; } } const e = p.n - 1; if (Math.hypot(p.x[e]! - X[X.length - 1]!, p.y[e]! - Y[Y.length - 1]!) > step * 0.3) { X.push(p.x[e]!); Y.push(p.y[e]!); } else { X[X.length - 1] = p.x[e]!; Y[Y.length - 1] = p.y[e]!; } return { x: Float64Array.from(X), y: Float64Array.from(Y), n: X.length };
}
/** Keeps spacing between 0.55 and 1.45 steps, moving no point: resampling the whole line each step would smooth the bends away. */
export function respace(p: Path, step: number): Path {
  const X: number[] = [p.x[0]!], Y: number[] = [p.y[0]!]; for (let i = 1; i < p.n; i++) { const x = p.x[i]!, y = p.y[i]!, d = Math.hypot(x - X[X.length - 1]!, y - Y[Y.length - 1]!); if (d < 0.55 * step && i < p.n - 1) continue; if (d > 1.45 * step && i > 1 && i < p.n - 1) { X.push((9 * (p.x[i - 1]! + x) - p.x[i - 2]! - p.x[i + 1]!) / 16); Y.push((9 * (p.y[i - 1]! + y) - p.y[i - 2]! - p.y[i + 1]!) / 16); } X.push(x); Y.push(y); }
  return { x: Float64Array.from(X), y: Float64Array.from(Y), n: X.length };
}
/** W over radius, signed: positive turns left. */
export function curvature(p: Path, W: number): Float64Array {
  const c = new Float64Array(p.n); for (let i = 1; i < p.n - 1; i++) { const ax = p.x[i]! - p.x[i - 1]!, ay = p.y[i]! - p.y[i - 1]!, bx = p.x[i + 1]! - p.x[i]!, by = p.y[i + 1]! - p.y[i]!, a = Math.hypot(ax, ay), b = Math.hypot(bx, by); c[i] = W * 2 * (ax * by - ay * bx) / (a * b * (a + b) + 1e-9); }
  for (let q = 0; q < 2; q++) { let l = c[0]!; for (let i = 1; i < p.n - 1; i++) { const t = c[i]!; c[i] = (l + 2 * t + c[i + 1]!) / 4; l = t; } } return c;
}
export interface MeanderIn { W: number; D: number; Cf: number; k: number; steps: number; bounds: [number, number] }   // k: metres moved per step at R1 = 1; bounds: valley walls in y at x
export interface Loop { p: Path; t: number }
/** Moves the line; calls `each` with every state. Ends are pinned outside the picture. */
export function migrate(p: Path, q: MeanderIn, each: (p: Path, t: number, cut: Loop[]) => void, wall?: (x: number, y: number) => [number, number, number]): Path {
  const ds = q.W * 0.45, al = 2 * q.Cf / q.D; p = resample(p, ds);
  for (let t = 0; t < q.steps; t++) {
    const c = curvature(p, q.W), nx = new Float64Array(p.n), ny = new Float64Array(p.n); let up = 0, w = 0; const e = Math.exp(-al * ds);
    for (let i = 0; i < p.n; i++) { up = up * e + clamp(c[i]!, -0.75, 0.75); w = w * e + 1; const i0 = Math.max(0, i - 1), i1 = Math.min(p.n - 1, i + 1), tx = p.x[i1]! - p.x[i0]!, ty = p.y[i1]! - p.y[i0]!, l = Math.hypot(tx, ty) || 1, pin = smooth(0, 14, i) * smooth(0, 14, p.n - 1 - i); let v = q.k * (-clamp(c[i]!, -0.75, 0.75) + 2.5 * up / w) * pin; let mx = ty / l * v, my = -tx / l * v; if (wall) { const [s, gx, gy] = wall(p.x[i]!, p.y[i]!); const out = mx * gx + my * gy; if (out > 0) { mx -= gx * out * (1 - s); my -= gy * out * (1 - s); } } nx[i] = mx; ny[i] = my; }
    for (let i = 0; i < p.n; i++) { p.x[i]! += nx[i]!; p.y[i]! += ny[i]!; }
    // neck cutoffs: hash the points, find a close pair far apart along the stream
    const cut: Loop[] = [], H = new Map<number, number[]>(), cs = q.W * 1.15, key = (x: number, y: number) => Math.floor(x / cs) * 65537 + Math.floor(y / cs); for (let i = 0; i < p.n; i++) { const k = key(p.x[i]!, p.y[i]!); (H.get(k) ?? H.set(k, []).get(k)!).push(i); }
    const X: number[] = [], Y: number[] = []; for (let i = 0; i < p.n; i++) { X.push(p.x[i]!); Y.push(p.y[i]!); let far = -1; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of H.get(key(p.x[i]! + a * cs, p.y[i]! + b * cs)) ?? []) if (j > i + 9 && j > far && Math.hypot(p.x[i]! - p.x[j]!, p.y[i]! - p.y[j]!) < cs) far = j; if (far > 0) { cut.push({ p: { x: p.x.slice(i, far + 1), y: p.y.slice(i, far + 1), n: far + 1 - i }, t }); i = far - 1; } }
    if (cut.length) p = path(X.map((x, i) => [x, Y[i]!])); p = respace(p, ds); each(p, t, cut);
  } return p;
}
/** Walks cells within `reach` of a line: distance off it (left positive), place along it (fractional index). */
export function along(r: Region, p: Path, reach: number, f: (i: number, off: number, s: number) => void, best: Float32Array, stamp: Int32Array, mark: number): void {
  const { n, dx } = r, list: number[] = [], side = SIDE.length === n * n ? SIDE : (SIDE = new Float32Array(n * n)), at = AT.length === n * n ? AT : (AT = new Float32Array(n * n));
  for (let k = 0; k < p.n - 1; k++) { const ax = p.x[k]!, ay = p.y[k]!, bx = p.x[k + 1]! - ax, by = p.y[k + 1]! - ay, l2 = bx * bx + by * by || 1, x0 = Math.max(0, Math.floor((Math.min(ax, ax + bx) - reach) / dx)), x1 = Math.min(n - 1, Math.ceil((Math.max(ax, ax + bx) + reach) / dx)), y0 = Math.max(0, Math.floor((Math.min(ay, ay + by) - reach) / dx)), y1 = Math.min(n - 1, Math.ceil((Math.max(ay, ay + by) + reach) / dx));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = (x + 0.5) * dx - ax, py = (y + 0.5) * dx - ay, u = clamp((px * bx + py * by) / l2, 0, 1), ex = px - u * bx, ey = py - u * by, d = Math.hypot(ex, ey); if (d > reach) continue; const i = y * n + x; if (stamp[i] !== mark) { stamp[i] = mark; list.push(i); best[i] = 1e9; } if (d < best[i]!) { best[i] = d; side[i] = bx * ey - by * ex > 0 ? d : -d; at[i] = k + u; } } }
  for (const i of list) f(i, side[i]!, at[i]!);
}
let SIDE = new Float32Array(0), AT = new Float32Array(0);

export interface PlainIn extends MeanderIn { slope: number; free: number; silt: number; forest: boolean }
/** Whole river plain on a flat region: runs the river, then lays bars, levees, swamps, oxbows, water and plants by age. */
export function plain(r: Region, q: PlainIn, start: Path): Path {
  const { n, dx } = r, N = n * n, left = new Float32Array(N).fill(-1e4), best = new Float32Array(N), stamp = new Int32Array(N).fill(-1), old = new Float32Array(N).fill(-1e4), deep = new Float32Array(N); let mark = 0; const loops: Loop[] = [];
  const last = migrate(start, q, (p, t, cut) => { if (t % 4 === 0 || cut.length || t === q.steps - 1) along(r, p, q.W * 0.5, i => { left[i] = t; old[i] = -1e4; }, best, stamp, mark++); for (const l of cut) { loops.push(l); along(r, l.p, q.W * 0.46, (i, off, s) => { old[i] = t; deep[i] = (1 - (off / q.W / 0.5) ** 2) * smooth(0, 5, Math.min(s, l.p.n - 1 - s)); }, best, stamp, mark++); } });
  along(r, last, q.W * 0.5, i => { old[i] = -1e4; }, best, stamp, mark++);
  const c = curvature(last, q.W), off = new Float32Array(N), at = new Float32Array(N), inside = new Uint8Array(N); along(r, last, q.W * 0.62, (i, o, s) => { off[i] = o; at[i] = s; inside[i] = 1; }, best, stamp, mark++);
  const d = distance(i => inside[i] === 1 && Math.abs(off[i]!) < q.W * 0.5, n, dx), T = q.steps, sand = cover(r, 'sand'), mud = cover(r, 'mud'), forest = cover(r, 'forest'), grass = cover(r, 'grass'), reed = cover(r, 'reed'), silt = cover(r, 'silt'), lag = 3; void lag;
  grass.fill(1); const age = left.slice(); blur(age, n, 1, 1);
  for (let i = 0; i < N; i++) {
    const x = (i % n + 0.5) * dx, y = (((i / n) | 0) + 0.5) * dx, z0 = (n * dx - x) * q.slope, a = T - age[i]!, ever = age[i]! > -500, w = z0 - q.free;                     // w: water surface of the river
    let swale = 0, z = z0 + 0.10 * q.D * Math.exp(-d[i]! / (q.W * 0.9)) - 0.09 * q.D * smooth(1, 9, d[i]! / q.W) + f2(x, y, 900, 0.25, 0.7, 40, r.seed);
    if (ever) { const young = Math.exp(-a / 45), ph = a / 17 + 0.35 * n2(x / 700, y / 700, r.seed + 8), rid = Math.cos(ph * 6.2832); z += 0.11 * q.D * rid * (0.35 + 0.65 * Math.exp(-a / 160)) - 0.42 * q.D * young; swale = smooth(0.1, -0.8, rid) * smooth(420, 40, a); }
    r.water[i] = -1e6; let wet = 0, fo = q.forest ? smooth(36, 105, a) * (0.95 - 0.1 * n2(x / 260, y / 260, r.seed + 3)) : 0, sa = ever ? smooth(30, 12, a) : 0, re = ever ? smooth(16, 32, a) * smooth(70, 40, a) : 0;
    if (old[i]! > -500 && deep[i]! > 0.15 * Math.min(1, (T - old[i]!) / 700)) { const g = T - old[i]!, f = Math.min(1, g / 700) ** 0.7, dep = q.D * 0.85 * (deep[i]! - 0.15 * f) * (1 - 0.72 * f); z = Math.min(z, z0 - 0.12 * q.D) - dep; const lw = z0 - q.free * 0.55 - 0.2 * f; if (z < lw) { r.water[i] = lw; r.silt[i] = 0.02 + 0.10 * Math.exp(-g / 60); wet = 1; } fo *= smooth(0.9, 0.35, deep[i]!) * (z < lw ? 0 : 1); re = Math.max(re, smooth(0.0, 0.25, 0.75 * f - deep[i]! * 0.3)); sa = 0; }
    if (inside[i]) { const s = at[i]!, k = Math.min(last.n - 2, s | 0), cv = mix(c[k]!, c[k + 1]!, s - k), u = off[i]! / (q.W * 0.5), outer = -Math.sign(cv) * u, k1 = clamp(Math.abs(cv) * 2.4, 0, 1), sec = Math.max(0, 1 - u ** 4), tilt = 1 + 0.85 * k1 * outer, bed = z0 - q.free - q.D * sec * Math.max(tilt, 0.05) + (outer < 0 ? 0.95 * q.free * k1 * smooth(-0.35, -1, outer) : 0), m = smooth(1.2, 0.98, Math.abs(u)); z = mix(z, bed, m);
      if (z < w) { r.water[i] = w; const l = Math.hypot(last.x[k + 1]! - last.x[k]!, last.y[k + 1]! - last.y[k]!) || 1, V = 1.3 * Math.sqrt(sec * Math.max(tilt, 0.1)); r.vx[i] = (last.x[k + 1]! - last.x[k]!) / l * V; r.vy[i] = (last.y[k + 1]! - last.y[k]!) / l * V; r.silt[i] = q.silt * (0.85 + 0.15 * sec * tilt); wet = 1; }
      if (outer < -0.2 && k1 > 0.15) { sa = 1; re = 0; } else if (Math.abs(u) > 0.9 && outer > 0) { silt[i] = 0.9; sa = 0; } if (Math.abs(u) < 1.02) fo = 0; }
    fo *= 1 - 0.75 * swale; re = Math.max(re, 0.8 * swale * (wet ? 0 : 1)); r.rock[i] = z - 8; r.soil[i] = 8; sand[i] = sa; forest[i] = fo * (wet ? 0 : 1); reed[i] = re; mud[i] = wet ? 0.8 : 0;
  }
  spread(r, 5); return last;
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** A gently bent line across the region with seeded wander, to start from. */
export function lazy(r: Region, y: number, wander: number, l: number): Path { const S = r.n * r.dx, g = new Rand(r.seed), p: [number, number][] = [], a = g.u() * 100; for (let x = -0.35 * S; x < 1.35 * S; x += l / 12) p.push([x, y + wander * n2(x / l + a, 0.5, r.seed) + wander * 0.3 * n2(x / l * 2.7 + a, 5.5, r.seed)]); return path(p); }
