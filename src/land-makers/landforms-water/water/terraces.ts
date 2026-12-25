// River terraces, incised meanders, slot canyon, travertine steps.
// Terraces: a meandering river that cuts down in bursts; each quiet spell planes a floor, the next burst leaves it as a step (climate or uplift).
// Incised meanders: the same river, steady uplift, strong rock: bends are kept and cut into gorges; necks break through and leave a round hill.
import { type Region, cover, distance, f2, h2, mix, n2, smooth, spread } from '../region.ts';
import { type MeanderIn, type Path, along, migrate } from './meander.ts';

export interface CutIn extends MeanderIn { fall: (t: number) => number; high: (x: number, y: number) => number; side: number }   // fall: river level at step t, m; side: steepest slope of the walls
/** Floor of every cell is the lowest river level that passed over it; walls between lie back to `side`. */
export function cutDown(r: Region, q: CutIn, start: Path): Path {
  const { n, dx } = r, N = n * n, floor = new Float32Array(N).fill(1e6), when = new Float32Array(N).fill(-1), best = new Float32Array(N), st = new Int32Array(N).fill(-1); let mk = 0;
  const last = migrate(start, q, (p, t) => { const z = q.fall(t); along(r, p, q.W * 0.62, (i, o) => { const u = Math.abs(o) / (q.W * 0.62), h = z + 0.6 * u ** 4; if (h < floor[i]!) { floor[i] = h; when[i] = t; } }, best, st, mk++); });
  for (let i = 0; i < N; i++) r.rock[i] = Math.min(q.high((i % n + 0.5) * dx, (((i / n) | 0) + 0.5) * dx), floor[i]!);
  // slopes fail to the angle that holds: sweep the lower envelope of cones
  const h = r.rock, a = q.side * dx, b = a * 1.4142; for (let k = 0; k < 2; k++) { for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x; h[i] = Math.min(h[i]!, h[i - 1]! + a, h[i - n]! + a, h[i - n - 1]! + b, h[i - n + 1]! + b); } for (let y = n - 2; y > 0; y--) for (let x = n - 2; x > 0; x--) { const i = y * n + x; h[i] = Math.min(h[i]!, h[i + 1]! + a, h[i + n]! + a, h[i + n + 1]! + b, h[i + n - 1]! + b); } }
  const sand = cover(r, 'sand'), z = q.fall(q.steps - 1); along(r, last, q.W * 0.62, (i, o, s) => { const u = Math.abs(o) / (q.W / 2), k = Math.min(last.n - 2, s | 0), ax = last.x[k + 1]! - last.x[k]!, ay = last.y[k + 1]! - last.y[k]!, l = Math.hypot(ax, ay) || 1; if (u < 1.05) { h[i] = Math.min(h[i]!, z - q.D * Math.max(0, 1 - u * u) + 0.3); r.water[i] = z - 0.7; r.vx[i] = ax / l * 1.2; r.vy[i] = ay / l * 1.2; r.silt[i] = 0.06; sand[i] = 0.9; } else sand[i] = 0.7; }, best, st, mk++);
  spread(r, 3); void distance; return last;
}
/** Plants and soil by how flat the ground is and how far above the river. */
export function dressCut(r: Region, wood: number, bare: number): void {
  const { n, dx } = r, h = r.rock, g = cover(r, 'grass'), f = cover(r, 'forest'), so = cover(r, 'soil'); for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x, s = Math.hypot(h[i + 1]! - h[i - 1]!, h[i + n]! - h[i - n]!) / 2 / dx, X = x * dx, Y = y * dx; so[i] = smooth(0.75, 0.4, s); g[i] = smooth(bare, bare * 0.7, s) * (r.water[i]! > h[i]! ? 0 : 1); f[i] = wood * smooth(bare * 1.25, bare * 0.9, s) * smooth(0.1, 0.6, f2(X, Y, 420, 0.7, 0.5, 30, 6) + 0.35 * smooth(0.12, 0.35, s) + wood * 0.4) * (r.water[i]! > h[i]! + 0.02 ? 0 : 1); if ((r.cover.sand?.[i] ?? 0) > 0.5) { f[i] = 0; g[i] = 0; } }
}
/** Hot or limey water runs over a rim, loses gas and leaves stone where it runs thinnest and fastest, so rims rise and pools level themselves behind them.
 *  Rule: rims grow by flow over them; pools fill to the lowest rim. Drawn as level sets of the slope. What makes them unlike each other: a rim's height grows
 *  until its fall undercuts it, so steps are spread as the logarithm of a normal curve; pools are as long as their step over the slope, so gentle ground has few wide
 *  ones and steep ground many small; rims bulge downhill in lobes that meet in cusps; tall faces carry a second generation of small basins. */
export function travertine(r: Region, base: (x: number, y: number) => number, step: number): void {
  const { n, dx } = r, N = n * n, tr = cover(r, 'travertine'), g = cover(r, 'grass'), f = cover(r, 'forest'), so = cover(r, 'soil'), lv = (s: number, k0: number, sd: number) => { const a = [k0]; let i = 0; const u = (k: number, q: number) => (h2(k, q, sd) & 0xffff) / 65536; while (a[a.length - 1]! < 120) { const z = Math.sqrt(-2 * Math.log(1 - u(i, 1) * 0.9999)) * Math.cos(6.2832 * u(i, 2)); a.push(a[a.length - 1]! + Math.min(3.2, Math.max(0.3, s * Math.exp(0.62 * z)))); i++; } return a; }, big = lv(step, -40, 21);
  const at = (a: number[], v: number) => { let lo = 0, hi = a.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m]! <= v) lo = m; else hi = m - 1; } return lo; };
  for (let i = 0; i < N; i++) { const X = (i % n + 0.5) * dx, Y = (((i / n) | 0) + 0.5) * dx, S = n * dx, side = Math.abs(X / S - 0.5) * 2 + 0.22 * n2(Y / 55, 1.5, 5) + 0.10 * n2(X / 19, Y / 19, 6) + 0.05 * n2(X / 6, Y / 6, 16), on = smooth(0.86, 0.62, side), z = base(X, Y), lobe = (l: number, s: number) => 0.55 - Math.abs(n2(X / l, Y / l, s));
    const v = z + 1.5 * n2(X / 46, Y / 46, 4) - 1.25 * lobe(21, 7) - 0.5 * lobe(7.5, 8) - 0.16 * lobe(2.6, 9), k = at(big, v), lo = big[k]!, H = big[k + 1]! - lo, t = (v - lo) / H, w = 0.16 + 0.10 * n2(X / 15, Y / 15, 22), rim = 0.10 * Math.min(1, H), level = big[k]!; let h: number, pool = false;
    if (t < w) { const u = t / w, below = k ? big[k - 1]! : lo - H; h = below + (lo - below) * u; const HH = lo - below; if (HH > 1.1) { const m = Math.floor(HH / 0.4), q = u * m + 0.45 * lobe(1.9, 23 + k), c = Math.floor(q), e = q - c; h = below + HH * Math.min(1, Math.max(0, (c + smooth(0, 0.35, e) + 0.18 * Math.exp(-(((e - 0.4) / 0.12) ** 2)) - 0.12 * smooth(0.5, 0.8, e)) / m)); } }
    else { const u = (t - w) * H; h = level + rim * Math.exp(-(((u - 0.2) / 0.15) ** 2)) - Math.min(1.15, 0.65 * H) * smooth(0.24, 0.62 + 0.25 * H, u) * smooth(1.0, 0.82, t); const dry = (h2(k, Math.floor(X / 30 + n2(X / 25, Y / 25, 24)), 25) & 255) / 255 < 0.16; pool = !dry; if (dry) h = Math.max(h, level - 0.16 + 0.05 * n2(X / 1.5, Y / 1.5, 26)); }
    const rough = z + 1.6 * smooth(0.55, 1.1, side) * 2 + 0.7 * n2(X / 30, Y / 30, 9) + 0.25 * n2(X / 7, Y / 7, 19); r.rock[i] = mix(rough, h, on); /* the level runs on under the rim and into the foot of the next face, so that the shore is where water and stone cross, not the edge of a cell */ if (on > 0.62 && (pool || t < w * 0.6 && k > 0)) r.water[i] = (pool ? level : big[k - 1]!) + 0.03; tr[i] = on; so[i] = 1 - on; g[i] = smooth(0.55, 0.15, on) * 0.8; f[i] = smooth(0.30, 0.0, on) * (0.35 + 0.65 * smooth(0.9, 1.35, side)); }
}
