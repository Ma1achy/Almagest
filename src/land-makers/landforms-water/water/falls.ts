// Waterfall, plunge pool and the gorge it leaves.
// Cause: a strong bed over weak ones, or a side valley left hanging. The fall eats the weak foot, the lip breaks and steps back, fastest in
// mid-stream where most water goes, so the lip bends upstream; the gorge below is as wide as the river was. Pool depth is of the order of the
// height of the fall until gravel shields it (Scheingross and Lamb 2016, ABSTRACT). Lower gravity: slower, higher falls and wider spray.
import { type Region, clamp, cover, f2, mix, n2, smooth } from '../region.ts';
import { type Path, along } from './meander.ts';

export interface FallIn { river: Path; W: number; lip: number; H: number; top: number; pool: number; gorge: number }   // lip: index along the river; gorge: width factor below
export function falls(r: Region, q: FallIn): void {
  const { n, dx } = r, N = n * n, best = new Float32Array(N), st = new Int32Array(N).fill(-1), off = new Float32Array(N).fill(1e6), at = new Float32Array(N), foam = cover(r, 'foam'), forest = cover(r, 'forest'), grass = cover(r, 'grass'), deb = cover(r, 'debris'), dark = cover(r, 'dark'), step = Math.hypot(q.river.x[1]! - q.river.x[0]!, q.river.y[1]! - q.river.y[0]!);
  along(r, q.river, 420, (i, o, s) => { off[i] = o; at[i] = s; }, best, st, 0);
  for (let i = 0; i < N; i++) {
    const X = (i % n + 0.5) * dx, Y = (((i / n) | 0) + 0.5) * dx, o = off[i]!, a = Math.abs(o), u = a / (q.W / 2), rough = f2(X, Y, 34, 0.5, 0.6, 2 * dx, 21), s = (at[i]! - q.lip) * step + 0.42 * q.W * Math.min(u, 1.6) ** 2 + 5 * rough;           // metres past the lip, which bends upstream in mid-river
    const hill = q.top + 5 + 13 * n2(X / 420, Y / 420, 22) + 4 * n2(X / 110, Y / 110, 23) + 0.035 * Math.min(a, 420), gw = q.W / 2 * q.gorge * (1 + 0.16 * n2(at[i]! * 0.07, o > 0 ? 1 : 6, 24)) * (0.96 + 0.25 * smooth(0, 260, s)), out = a - gw + 4 * rough, low = q.top - q.H; let z = hill, w = -1e6, fo = 0;
    if (a < 415) {
      if (s < 0) { const b = q.top - 1.6 * Math.max(0, 1 - u * u) - 0.25 * rough; z = mix(b, Math.max(hill, q.top + 0.8), smooth(0.96, 1.28, u)); if (u < 1.12) { w = q.top - 0.15 - 0.35 * smooth(-14, 0, s) ; fo = 0.75 * smooth(-60, -4, s) * smooth(-0.1, 0.6, rough + 0.25) ; } const isl = smooth(0.95, 1.2, n2(X / 26, Y / 26, 25)) * smooth(-10, -40, s); z += 2.2 * isl; }
      else { const wall = out < 0 ? 0 : 1, talus = smooth(26, 2, -out) * 9 * (0.7 + 0.5 * rough), pool = q.pool * Math.exp(-(((s - 0.35 * q.H) / (0.55 * q.H)) ** 2)) * smooth(1.05, 0.5, u), floor = low - 2.2 * smooth(1.0, 0.3, a / gw) - pool + Math.max(0, talus - 2) * smooth(0, 60, s), face = smooth(0, 5, s); z = out > 0 ? mix(low + 4, Math.max(hill, q.top), smooth(0, 7 + 5 * smooth(0, 1, rough), out)) : mix(q.top - 0.5, floor, face); if (out < 6) w = low; void wall;
        if (s < 9 && u < 1.05) { w = mix(q.top - 0.5, low, clamp((s / 7) ** 1.7, 0, 1)); z = Math.min(z, w - 0.3); fo = 1; } else if (w > -1e5) { const t = 0.9 * Math.exp(-s / (0.9 * q.H)) + 0.25 * smooth(0.4, 1.1, n2(at[i]! * 0.22, o / 14, 26)) * smooth(900, 60, s); fo = clamp(t * smooth(1.5, 0.7, u) + 0.35 * Math.exp(-s / 160) * rough, 0, 1); } deb[i] = out < 0 && z > low - 0.8 ? 1 : 0; dark[i] = out > 0 && out < 14 ? 0.4 * Math.exp(-s / 120) : 0; } }
    const flat = z > q.top + 0.6; forest[i] = flat && out > (s > 0 ? 6 : -1e9) ? smooth(-0.5, 0.35, n2(X / 60, Y / 60, 27) + 0.55) : s > 60 && out < 0 && z > low + 2.5 ? 0.6 : 0; grass[i] = flat ? 1 : 0.0; r.rock[i] = z; r.water[i] = w; foam[i] = fo; const k = Math.min(q.river.n - 2, at[i]! | 0), ax = q.river.x[k + 1]! - q.river.x[k]!, ay = q.river.y[k + 1]! - q.river.y[k]!, l = Math.hypot(ax, ay) || 1; r.vx[i] = ax / l * 2.5; r.vy[i] = ay / l * 2.5; r.silt[i] = 0.004;
  }
  // spray hangs over the pool, thickest at its foot
  const li = Math.min(q.river.n - 3, q.lip + Math.round(0.35 * q.H / step)), lx = q.river.x[li]!, ly = q.river.y[li]!, dxr = q.river.x[li + 1]! - lx, dyr = q.river.y[li + 1]! - ly, l0 = Math.hypot(dxr, dyr) || 1; r.mist = [-0.33, 0, 0.33].flatMap(k => { const X = lx - dyr / l0 * k * q.W, Y = ly + dxr / l0 * k * q.W; return [[X, Y, q.top - q.H + 7, 15, 0.022], [X + dxr / l0 * 14, Y + dyr / l0 * 14, q.top - q.H * 0.55, 26, 0.0045]] as [number, number, number, number, number][]; });
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x; if (r.water[i]! < -1e5) for (const k of [1, -1, n, -n, n + 1, n - 1, 1 - n, -n - 1]) if (r.water[i + k]! > r.rock[i]! - 1.5 && r.water[i + k]! < r.rock[i]!) { r.water[i] = r.water[i + k]! - 0.01; break; } }
}
