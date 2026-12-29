// A lava lake as moving plates of crust. Map-scale solve on the CPU, from a seed, in fixed steps: the same answer everywhere.
// Each plate is rigid and carries its own raster of birth times, so its pattern is moved, never resampled: seams stay sharp and nothing swims.
// Crust is born where plates part, on both sides of the seam; it is lost where one plate rides over another and at the sinking shore.
import { fbm, hash, mix, n3, rnd, sat, shared, smooth } from '../planet-lava/fast.ts';

export interface LakeSpec { seed: number; size: number; n: number; speed: number; plates: number; dt: number; time: number; shots: number[]; overturn?: { t: number; speed: number; dir: number }; round?: number }
/** One moment. age s; id plate; pu, pv metres in the plate's own frame; spat 0..1 spatter; mask distance inside the shore, m. */
export interface LakeMap { n: number; size: number; age: Float32Array; id: Float32Array; pu: Float32Array; pv: Float32Array; shore: Float32Array; stir: Float32Array }
interface Plate { x: number; y: number; a: number; vx: number; vy: number; w: number; rank: number; birth: Float32Array; seen: Int32Array; area: number; sx: number; sy: number; svx: number; svy: number; sw: number; sr: number; kx: number; ky: number; gain: number; alive: boolean; cx: number; cy: number; split: number }

/** Signed distance inside the shore (m, positive inside) of a rough oval. */
export function shoreAt(s: LakeSpec, x: number, y: number): number {
  const a = Math.atan2(y, x), R = s.size * 0.44, q = s.round ?? 0.8, r = Math.hypot(x, y / q);
  const lim = R * (1 + 0.10 * n3(Math.cos(a) * 1.3 + s.seed, Math.sin(a) * 1.3, 2.5) + 0.05 * n3(Math.cos(a) * 4 + s.seed, Math.sin(a) * 4, 7.5) + 0.018 * n3(Math.cos(a) * 14, Math.sin(a) * 14 + s.seed, 1.5) + 0.008 * n3(Math.cos(a) * 45, Math.sin(a) * 45 + s.seed, 1.5));
  return (lim - r) * mix(q, 1, Math.abs(Math.cos(a)));
}
/** Drive under the crust: away from the source, toward the sinking shore, with slow eddies. m/s. */
function drive(s: LakeSpec, x: number, y: number, t: number, o: number[]): void {
  const R = s.size / 2, a0 = rnd(s.seed, 1, 1) * 6.283, sx = Math.cos(a0) * R * 0.45, sy = Math.sin(a0) * R * 0.36, kx = -Math.cos(a0 + 0.5) * R * 0.95, ky = -Math.sin(a0 + 0.5) * R * 0.76;
  const ax = x - sx, ay = y - sy, d = Math.hypot(ax, ay) + R * 0.12, bx = kx - x, by = ky - y, e = Math.hypot(bx, by) + R * 0.15, L = R * 0.8, q = 0.02 * L, T = t / 400;
  const psi = (u: number, v: number) => n3(u / L + s.seed * 3.1, v / L, T) * L * 0.55, gx = (psi(x + q, y) - psi(x - q, y)) / (2 * q), gy = (psi(x, y + q) - psi(x, y - q)) / (2 * q);
  o[0] = s.speed * (0.65 * ax / d + 0.75 * bx / e + gy); o[1] = s.speed * (0.65 * ay / d + 0.75 * by / e - gx);
}
const kink = (x: number, seed: number) => { const i = Math.floor(x), f = x - i; return mix(rnd(i, seed, 5), rnd(i + 1, seed, 5), f) - 0.5; };

/** Places on the sinking shore that spatter: x, y, radius (m), period (s). */
export function spatter(s: LakeSpec): number[][] { const half = s.size / 2, h = s.size / s.n; return [0, 1, 2, 3].map(i => { const a0 = rnd(s.seed, 1, 1) * 6.283 + 3.64 + (rnd(i, s.seed, 6) - 0.5) * 2.6; let r = half; while (shoreAt(s, Math.cos(a0) * r, Math.sin(a0) * r) < s.size * 0.012) r -= h; return [Math.cos(a0) * r, Math.sin(a0) * r, s.size * (0.012 + 0.02 * rnd(i, s.seed, 7)), 25 + 50 * rnd(i, s.seed, 8)]; }); }
export function solveLake(s: LakeSpec, onShot: (k: number, m: LakeMap) => void): { steps: number; plates: number } {
  const n = s.n, h = s.size / n, N = n + 2, half = s.size / 2, own = new Int16Array(n * n).fill(-1), nxt = new Int16Array(n * n).fill(-1), shore = new Float32Array(n * n), plates: Plate[] = [], o = [0, 0]; let ranks = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) shore[j * n + i] = shoreAt(s, (i + 0.5) * h - half, (j + 0.5) * h - half);
  const make = (x: number, y: number): number => {
    let k = plates.findIndex(p => !p.alive); const p: Plate = { x, y, a: 0, vx: 0, vy: 0, w: 0, rank: ranks++ + rnd(ranks, s.seed, 9) * 30, birth: k >= 0 ? plates[k]!.birth.fill(-1e9) : new Float32Array(N * N).fill(-1e9), seen: k >= 0 ? plates[k]!.seen.fill(-99) : new Int32Array(N * N).fill(-99), area: 1, sx: 0, sy: 0, svx: 0, svy: 0, sw: 0, sr: 0, kx: 0, ky: 0, gain: 0.7 + 0.6 * rnd(ranks, s.seed, 4), alive: true, cx: x, cy: y, split: 0 };
    if (k >= 0) plates[k] = p; else { k = plates.length; plates.push(p); } return k;
  };
  const wrap = (u: number) => { u %= N; return u < 0 ? u + N : u; };
  /** index in plate p's raster of a lake point (m) */
  const cellOf = (p: Plate, x: number, y: number) => { const c = Math.cos(p.a), q = Math.sin(p.a), dx = x - p.x, dy = y - p.y, u = c * dx + q * dy, v = -q * dx + c * dy; return wrap(Math.floor(v / h)) * N + wrap(Math.floor(u / h)); };
  // start: seeded pieces, ages up to some minutes
  const K = s.plates, cs = Array.from({ length: K }, (_, i) => { const a = i * 2.4, r = half * 0.85 * Math.sqrt((i + 0.5) / K); return [Math.cos(a) * r, Math.sin(a) * r, make(Math.cos(a) * r, Math.sin(a) * r)]; });
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = j * n + i; if (shore[q]! <= 0) continue; const x = (i + 0.5) * h - half, y = (j + 0.5) * h - half, wx = x + 0.09 * s.size * fbm(x, y, s.seed, s.size / 6, 4, 0.5, h), wy = y + 0.09 * s.size * fbm(x, y, s.seed + 50, s.size / 6, 4, 0.5, h); let b = 1e9, w = 0; for (const c of cs) { const d = (wx - c[0]!) ** 2 + (wy - c[1]!) ** 2; if (d < b) { b = d; w = c[2]!; } } own[q] = w; const p = plates[w]!, k = cellOf(p, x, y); p.birth[k] = -60 - 900 * rnd(w, s.seed, 3); p.seen[k] = 0; }
  const B = 16, nb = Math.ceil(n / B), lists: number[][] = Array.from({ length: nb * nb }, () => []), steps = Math.round(s.time / s.dt); let shot = 0;
  const sites = spatter(s);
  for (let st = 1; st <= steps; st++) {
    const t = st * s.dt, turn = s.overturn && t > s.overturn.t ? (t - s.overturn.t) * s.overturn.speed - half : -1e9, tc = Math.cos(s.overturn?.dir ?? 0), ts = Math.sin(s.overturn?.dir ?? 0);
    for (const p of plates) { if (!p.alive) continue; if (st > 1 && p.area < 4) { p.alive = false; continue; } p.sx = p.sy = p.svx = p.svy = p.sw = p.sr = p.area = 0; }
    // rigid motion that best follows the drive over each plate
    for (let j = 2; j < n; j += 4) for (let i = 2; i < n; i += 4) { const w = own[j * n + i]!; if (w < 0 || !plates[w]!.alive) continue; const p = plates[w]!, x = (i + 0.5) * h - half, y = (j + 0.5) * h - half; drive(s, x, y, t, o); p.area++; p.sx += x; p.sy += y; p.svx += o[0]!; p.svy += o[1]!; p.sw += (x - p.cx) * o[1]! - (y - p.cy) * o[0]!; p.sr += (x - p.cx) ** 2 + (y - p.cy) ** 2; }
    for (const p of plates) if (p.alive) {
      const A = p.area || 1, k = Math.min(1, s.dt / 12), cx = p.sx / A, cy = p.sy / A, f = p.gain * (0.75 + 0.5 * rnd(Math.floor(t / 90), p.rank | 0, s.seed));
      p.vx += k * (p.svx / A * f - p.vx); p.vy += k * (p.svy / A * f - p.vy); p.w += k * (0.7 * p.sw / (p.sr + 40 * h * h) - p.w); p.kx *= 1 - s.dt / 60; p.ky *= 1 - s.dt / 60;
      const vx = p.vx + p.kx, vy = p.vy + p.ky, da = p.w * s.dt, rx = p.x - cx, ry = p.y - cy, c = Math.cos(da), q = Math.sin(da);   // turn about the plate's middle
      p.x = cx + c * rx - q * ry + vx * s.dt; p.y = cy + q * rx + c * ry + vy * s.dt; p.a += da; p.cx = cx; p.cy = cy;
    }
    for (const l of lists) l.length = 0;
    for (let j = 0; j < n; j += 2) for (let i = 0; i < n; i += 2) { const w = own[j * n + i]!; if (w < 0) continue; for (let b = Math.max(0, ((j - 3) / B) | 0); b <= Math.min(nb - 1, ((j + 3) / B) | 0); b++) for (let a = Math.max(0, ((i - 3) / B) | 0); a <= Math.min(nb - 1, ((i + 3) / B) | 0); a++) { const l = lists[b * nb + a]!; if (!l.includes(w)) l.push(w); } }
    for (const l of lists) l.sort((a, b) => plates[b]!.rank - plates[a]!.rank);
    let hot = -1; if (turn > -1e8) { hot = plates.findIndex(p => p.alive && p.split === 777 && p.area < n * n / 16 / 7); if (hot < 0) { hot = make(tc * Math.max(turn, -half), ts * Math.max(turn, -half)); plates[hot]!.split = 777; plates[hot]!.rank += 1e4; } }
    const cs2 = plates.map(p => [Math.cos(p.a), Math.sin(p.a)]);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const q = j * n + i; nxt[q] = -1; if (shore[q]! <= 0) continue; const x = (i + 0.5) * h - half, y = (j + 0.5) * h - half, l = lists[(j / B | 0) * nb + (i / B | 0)]!; let fresh = false;
      if (turn > -1e8) { const e = x * tc + y * ts + 0.05 * s.size * n3(x / (s.size * 0.14), y / (s.size * 0.14), s.seed) + 0.015 * s.size * n3(x / (s.size * 0.03), y / (s.size * 0.03), t / 9); if (e < turn && e > turn - s.overturn!.speed * 7) fresh = true; }
      for (const g of sites) { const dx = x - g[0]!, dy = y - g[1]!; if (dx * dx + dy * dy > 3.8 * g[2]! * g[2]!) continue; const r = g[2]! * (0.45 + 0.75 * Math.max(0, Math.sin(t / g[3]! * 6.283 + g[3]!))) * (1 + 0.6 * n3(x / 3.1, y / 3.1, t / 3)); if (dx * dx + dy * dy < r * r) fresh = true; }
      if (!fresh) for (const w of l) { const p = plates[w]!; if (!p.alive) continue; const c = cs2[w]!, dx = x - p.x, dy = y - p.y, u = wrap(Math.floor((c[0]! * dx + c[1]! * dy) / h)), v = wrap(Math.floor((-c[1]! * dx + c[0]! * dy) / h)), k = v * N + u; if (p.seen[k]! >= st - 3 && p.birth[k]! > -1e8) { nxt[q] = w; p.seen[k] = st; if (u > 0 && v > 0 && u < N - 1 && v < N - 1) for (const e of [k - 1, k + 1, k - N, k + N]) if (p.seen[e]! >= st - 3) p.seen[e] = st; break; } }
      if (nxt[q]! < 0) nxt[q] = fresh && hot >= 0 ? -3 - hot : -2;
    }
    // new crust joins the plate on one side of the seam; which side changes slowly along it, so seams jump and zigzag
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const q = j * n + i; if (nxt[q]! > -2) continue; let w = -1; if (nxt[q]! <= -3) w = -3 - nxt[q]!;
      else { const sd = n3(i * h / 7, j * h / 7, t / 60) > 0 ? 1 : -1, d0 = hash(i >> 3, j >> 3, 5) & 7; for (let r = 1; r < 5 && w < 0; r++) for (let e = 0; e < 8; e++) { const a = ((d0 & 3) + (sd > 0 ? 0 : 4) + (e & 1 ? -(e + 1 >> 1) : e >> 1) + 16) & 7, ii = i + [1, 1, 0, -1, -1, -1, 0, 1][a]! * r, jj = j + [0, 1, 1, 1, 0, -1, -1, -1][a]! * r; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue; const g = nxt[jj * n + ii]!; if (g >= 0) { w = g; break; } } }
      // a pinhole left by turning the raster, not a seam: take the age beside it
      let old = -1e9; if (w >= 0 && i > 0 && j > 0 && i < n - 1 && j < n - 1) { let c = 0; for (const e of [-1, 1, -n, n, -n - 1, -n + 1, n - 1, n + 1]) if (nxt[q + e] === w) c++; if (c >= 6) { const p = plates[w]!; for (const e of [[-1, 0], [1, 0], [0, 1], [0, -1]]) { const b = p.birth[cellOf(p, (i + 0.5 + e[0]!) * h - half, (j + 0.5 + e[1]!) * h - half)]!; if (b > -1e8) { old = b; break; } } } }
      if (w < 0) w = own[q]! >= 0 && plates[own[q]!]!.alive ? own[q]! : Math.max(0, plates.findIndex(p => p.alive)); const p = plates[w]!, x = (i + 0.5) * h - half, y = (j + 0.5) * h - half, k = cellOf(p, x, y); p.birth[k] = old > -1e8 ? old : t - s.dt * rnd(i, j, st); p.seen[k] = st; own[q] = w; nxt[q] = -10 - w;
    }
    for (let q = 0; q < n * n; q++) own[q] = nxt[q]! <= -10 ? -10 - nxt[q]! : nxt[q]!;
    // big plates tear along a kinked line
    const live = plates.filter(p => p.alive).length;
    if (st % Math.round(8 / s.dt) === 0) for (let w = 0; w < plates.length; w++) {
      const p = plates[w]!, share = p.area * 16 / (n * n * 0.48); if (!p.alive || share < 0.05 || live > s.plates * 1.6) continue; if (rnd(st, w, s.seed) > share * 1.1 * (live < s.plates ? 1.6 : 0.5)) continue;
      drive(s, p.cx, p.cy, t, o); const a = Math.atan2(o[1]!, o[0]!) + (rnd(st, w, 2) - 0.5) * 1.6, c = Math.cos(a), q = Math.sin(a), off = (rnd(st, w, 3) - 0.5) * 0.3 * Math.sqrt(p.area * 16) * h, v = make(p.x, p.y), z = plates[v]!; z.a = p.a; z.vx = p.vx; z.vy = p.vy; z.w = p.w; z.split = p.split; z.cx = p.cx; z.cy = p.cy; if (p.split === 777) z.rank += 1e4;
      const kick = s.speed * (0.25 + 0.5 * rnd(st, w, 4)); z.kx = c * kick; z.ky = q * kick; p.kx -= c * kick * 0.5; p.ky -= q * kick * 0.5;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (own[j * n + i] === w) { const x = (i + 0.5) * h - half, y = (j + 0.5) * h - half, l = -(x - p.cx) * q + (y - p.cy) * c, e = (x - p.cx) * c + (y - p.cy) * q - off - 0.16 * s.size * kink(l / (s.size * 0.085), st + w) - 0.05 * s.size * kink(l / (s.size * 0.024), st + w + 1) - 0.012 * s.size * kink(l / (s.size * 0.007), st + w + 2); if (e > 0) { const k = cellOf(p, x, y), k2 = cellOf(z, x, y); z.birth[k2] = p.birth[k]!; z.seen[k2] = st; for (const d of [1, -1, N, -N]) { const e = k + d; if (e >= 0 && e < N * N && p.birth[e]! > -1e8 && p.seen[e]! >= st - 9 && z.seen[e]! < st) { z.birth[e] = p.birth[e]!; z.seen[e] = st; } } p.seen[k] = -99; own[j * n + i] = v; z.area += 1 / 16; } }
    }
    while (shot < s.shots.length && t >= s.shots[shot]! - 1e-9) {
      const m: LakeMap = { n, size: s.size, age: shared(n * n), id: shared(n * n), pu: shared(n * n), pv: shared(n * n), shore: shared(n * n), stir: shared(n * n) }; m.shore.set(shore);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = j * n + i, w = own[q]!; m.id[q] = w; if (w < 0) { m.age[q] = 1e5; continue; } const p = plates[w]!, x = (i + 0.5) * h - half, y = (j + 0.5) * h - half, c = Math.cos(p.a), e = Math.sin(p.a); m.age[q] = Math.max(0.05, t - p.birth[cellOf(p, x, y)]!); m.pu[q] = c * (x - p.x) + e * (y - p.y); m.pv[q] = -e * (x - p.x) + c * (y - p.y); }
      onShot(shot++, m);
    }
  }
  return { steps, plates: plates.filter(p => p.alive).length };
}
void sat; void smooth;
