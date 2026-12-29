// Braided river: many shallow threads that split and join round bars, and leave dry ones behind.
// Cause: loose bed with no bank strength, steep, much bedload: young mountains, glacier snouts, land before plants, Mars's fans.
// Each thread carries a share of the water; its width goes as share^0.5 and depth as share^0.4 (hydraulic geometry), bends as in meander.ts.
// Threads run whole from head to foot, so water never stops in a hollow; bars are what lies between them. Older generations are
// dry, partly filled and overgrown. The cellular rule of Murray and Paola 1994 was tried first: at this scale it dug lone trenches.
import { type Region, Rand, clamp, cover, f2, mix, n2, smooth, spread } from '../region.ts';
import { type Path, along, curvature, migrate, path } from './meander.ts';

export interface BraidIn { axis: (x: number) => number; width: number; W: number; D: number; threads: number; ages: number; bed: (x: number, y: number) => number; milk: number; green: number; from?: number }   // from: x where the river begins (an ice front)
/** Lays the braid plain where `bed` is the plain's mean surface; writes only inside the belt. Returns the belt weight. */
export function braided(r: Region, q: BraidIn): Float32Array {
  const { n, dx } = r, N = n * n, S = n * dx, g = new Rand(r.seed + 77), z = new Float32Array(N), age = new Float32Array(N).fill(99), wat = new Float32Array(N), belt = new Float32Array(N), best = new Float32Array(N), stamp = new Int32Array(N).fill(-1), gravel = cover(r, 'gravel'), sand = cover(r, 'sand'), grass = cover(r, 'grass'), forest = r.cover.forest; let mark = 0;
  for (let i = 0; i < N; i++) { const x = (i % n + 0.5) * dx, y = (((i / n) | 0) + 0.5) * dx, d = Math.abs(y - q.axis(x)) / (q.width / 2 * (1 + 0.16 * n2(x / (q.width * 0.8), y > q.axis(x) ? 3.3 : 7.7, r.seed + 9))); belt[i] = smooth(1.03, 0.97, d) * (q.from === undefined ? 1 : smooth(q.from - 40, q.from + 60, x)) * (r.ice[i]! > 0 ? 0 : 1); if (belt[i]! > 0) z[i] = q.D * (0.35 * n2(x / q.W / 2.6, y / q.W / 1.1, r.seed + 2) + 0.18 * n2(x / q.W, y / q.W / 0.45, r.seed + 3)); }
  const vx = new Float32Array(N), vy = new Float32Array(N);
  for (let a = q.ages; a >= 0; a--) {
    const list: { p: Path; W: number; D: number }[] = []; const lay = (share: number, k: number) => {
      const W = q.W * Math.sqrt(share), D = q.D * share ** 0.4, free = q.width / 2 - W * 0.8, L = 5.5 * Math.sqrt(W * q.width) * 0.8, o = g.u() * 1e3, pts: [number, number][] = []; for (let x = -0.3 * S; x < 1.3 * S; x += W * 0.6) { const u = clamp(0.62 * n2(x / L + o, k * 3.1, r.seed + 20 + a) + 0.25 * n2(x / L * 2.6 + o, k * 5.3, r.seed + 21 + a), -1.25, 1.25); pts.push([x, q.axis(x) + free * u * 0.8]); }
      let p = path(pts); p = migrate(p, { W, D, Cf: 0.02, k: W * 0.035, steps: 26, bounds: [0, 0] }, () => { }, (x, y) => { const d = (y - q.axis(x)) / free; return [clamp(1.3 - Math.abs(d), 0, 1), 0, Math.sign(d)]; }); list.push({ p, W, D }); };
    let left = 1; for (let k = 0; k < q.threads; k++) { const s = k < q.threads - 1 ? left * (0.28 + 0.3 * g.u()) : left; left -= s; lay(s, k); } for (let k = 0; k < q.threads * 2; k++) lay(0.012 + 0.05 * g.u() ** 2, 40 + k);
    const fill = a === 0 ? 0 : clamp(0.25 + 0.6 * a / q.ages, 0, 0.9);
    for (const { p, W, D } of list) { const c = curvature(p, W); along(r, p, W * 1.7, (i, off, s) => {
      if (belt[i]! <= 0) return; const x = (i % n + 0.5) * dx, y = (((i / n) | 0) + 0.5) * dx, k = Math.min(p.n - 2, s | 0), cv = clamp(c[k]!, -0.6, 0.6), w = 0.5 * W * (1 + 0.38 * n2(s * 0.09, 0.5, r.seed + a * 7 + 3) + 0.18 * n2(s * 0.31, off > 0 ? 2.5 : 8.5, r.seed + 4)), u = off / Math.max(w, 1), out = -Math.sign(cv) * u, sec = 1 - u * u;
      if (Math.abs(u) < 1.02) { const pool = 0.75 + 0.45 * n2(s * 0.12, 3.5, r.seed + a), bed = -D * (0.25 + sec * clamp(pool + 1.5 * Math.abs(cv) * out, 0.12, 1.7)), t = bed * (1 - fill); if (a === 0 ? true : t < z[i]! || true) { const m = smooth(1.02, 0.86, Math.abs(u)); z[i] = a === 0 ? mix(z[i]!, Math.min(z[i]!, t), m) : mix(z[i]!, t, m); } age[i] = a; if (a === 0) { const l = Math.hypot(p.x[k + 1]! - p.x[k]!, p.y[k + 1]! - p.y[k]!) || 1, V = 2.1 * Math.sqrt(Math.max(sec, 0)) * (D / q.D) ** 0.6; wat[i] = 1; if (V > Math.hypot(vx[i]!, vy[i]!)) { vx[i] = (p.x[k + 1]! - p.x[k]!) / l * V; vy[i] = (p.y[k + 1]! - p.y[k]!) / l * V; } } }
      else if (a > 0) { const h = 0.30 * D * smooth(1.7, 1.05, Math.abs(u)); if (z[i]! < h) z[i] = mix(z[i]!, h, 0.5 * smooth(3.4, 1.1, Math.abs(u))); } void x; void y;
    }, best, stamp, mark++); }
  }
  for (let i = 0; i < N; i++) { const b = belt[i]!; if (b <= 0) continue; const x = (i % n + 0.5) * dx, y = (((i / n) | 0) + 0.5) * dx, base = q.bed(x, y), h = base + z[i]! + f2(x, y, 60, 0.06 * q.D, 0.7, 2 * dx, r.seed + 60), a = age[i]!;
    const now = r.rock[i]! + r.soil[i]!, top = mix(now, h, b), stage = base - 0.24 * q.D; r.rock[i] = top - 5; r.soil[i] = 5; r.water[i] = -1e6; if (top < stage && b > 0.5) { r.water[i] = stage; r.vx[i] = vx[i]!; r.vy[i] = vy[i]!; r.silt[i] = q.milk; }
    const old = a > q.ages * 0.7 ? 1 : a / q.ages, veg = smooth(0.62, 1.05, old + 0.35 * z[i]! / q.D + 0.22 * n2(x / 45, y / 45, r.seed + 12)) * q.green; gravel[i] = b; grass[i] = mix(grass[i]!, veg, b); sand[i] = mix(sand[i]!, a > 0 && a < 3 && z[i]! < -0.1 * q.D ? 0.75 : 0, b); if (forest) forest[i] = mix(forest[i]!, 0, smooth(0, 0.3, b)); }
  spread(r, 3); return belt;
}
