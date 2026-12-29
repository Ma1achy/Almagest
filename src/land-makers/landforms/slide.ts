// A slope that fails: the mass leaves a scar, runs out as a dry flow and stops as a lobe.
// Depth-averaged flow with Coulomb friction (after Savage and Hutter 1989), upwind on a staggered grid, written here.
import { noise, sat, shown, smooth } from '../planet-surfaces/core.ts';
import { type Kind } from '../planet-surfaces/worlds.ts';
import { at as home, past } from '../terrain/edge.ts';
import { floorAt, top as open } from '../terrain/floor.ts';
import { DUSTY, type Dress, type Ground, type Look, mottle } from './scene.ts';
import { keep } from './store.ts';
import { Tile } from './tile.ts';
export interface SlideSpec { seed: number; n?: number; dx: number; /** height of the slope */ H: number; g: number; /** friction at the bed: 0.6 small falls, 0.1 to 0.2 for great ones (Lucas and others) */ mu: number; world: Kind }
/** Steps the flow until it rests. z bed, h depth; both changed in place. Returns seconds of flow. */
export function flow(z: Float32Array, h: Float32Array, n: number, dx: number, g: number, mu: number, tmax: number): number {
  const u = new Float32Array(n * n), v = new Float32Array(n * n), f = new Float32Array(n * n), k = new Float32Array(n * n); let t = 0;
  while (t < tmax) {
    let c = 1, live = 0, wet = 0; for (let i = 0; i < h.length; i++) if (h[i]! > 0.01) { if (h[i]! > 0.5) wet++; const s = Math.max(Math.abs(u[i]!), Math.abs(v[i]!)); if (s > 1 && h[i]! > 0.5) live++; const w = s + Math.sqrt(g * h[i]!); if (w > c) c = w; } if (t > 5 && live < 0.01 * wet) break; const dt = 0.3 * dx / c; t += dt;
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
      const o = y * n + x, hx = Math.max(h[o]!, h[o + 1]!), hy = Math.max(h[o]!, h[o + n]!);
      if (hx > 0.01) { const vv = 0.25 * (v[o]! + v[o + 1]! + v[o - n]! + v[o - n + 1]!), a = u[o]!, ux = a > 0 ? a - u[o - 1]! : u[o + 1]! - a, uy = vv > 0 ? a - u[o - n]! : u[o + n]! - a; let w = a - dt * ((a * ux + vv * uy) / dx + g * (z[o + 1]! + h[o + 1]! - z[o]! - h[o]!) / dx); const sp = Math.hypot(w, vv) + 1e-6, r = mu * g * dt * Math.abs(w) / sp; f[o] = Math.abs(w) <= r ? 0 : w - Math.sign(w) * r; } else f[o] = 0;
      if (hy > 0.01) { const uu = 0.25 * (u[o]! + u[o + n]! + u[o - 1]! + u[o + n - 1]!), a = v[o]!, vx = uu > 0 ? a - v[o - 1]! : v[o + 1]! - a, vy = a > 0 ? a - v[o - n]! : v[o + n]! - a; let w = a - dt * ((uu * vx + a * vy) / dx + g * (z[o + n]! + h[o + n]! - z[o]! - h[o]!) / dx); const sp = Math.hypot(w, uu) + 1e-6, r = mu * g * dt * Math.abs(w) / sp; k[o] = Math.abs(w) <= r ? 0 : w - Math.sign(w) * r; } else k[o] = 0;
    }
    u.set(f); v.set(k); f.fill(0); k.fill(0); const q = dt / dx;
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const o = y * n + x; f[o] = u[o]! * (u[o]! > 0 ? h[o]! : h[o + 1]!); k[o] = v[o]! * (v[o]! > 0 ? h[o]! : h[o + n]!); const a = 0.24 * h[o]! / q, b = 0.24 * h[o + 1]! / q, c = 0.24 * h[o + n]! / q; f[o] = Math.max(-b, Math.min(a, f[o]!)); k[o] = Math.max(-c, Math.min(a, k[o]!)); }
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const o = y * n + x; h[o]! -= q * (f[o]! - f[o - 1]! + k[o]! - k[o - n]!); if (h[o]! < 0) h[o] = 0; }
  } return t;
}
export class Slide implements Ground {
  air?: Ground['air']; steep = true; z: Tile; h: Tile; s: SlideSpec; top: number; L: number;
  constructor(s: SlideSpec) {
    const n = s.n ?? 512, dx = s.dx, H = s.H, N = n * n, L = this.L = n * dx, sd = s.seed; this.s = s; if (s.world === 'earth') { this.air = DUSTY; this.dress = { rock: { bed: 8, joint: 14, massive: 0.3, relief: 0.35, stain: 0.2, seed: s.seed + 90 }, floor: { stone: 1.6, cover: 0.5, sharp: 0.9, wash: 0, shrub: 0.7, shrubs: 0.25, tuft: 0.3, rough: 0.05, seed: s.seed + 200 }, loose: (_x, _y, st) => smooth(0.95, 0.5, st), stone: [['gravel', 0.7]], sand: [['soil', 0.3]] }; }
    const a = keep(`slide2-${sd}-${n}-${dx}-${H}-${s.mu}-${s.g.toFixed(1)}`, () => {
      const z = new Float32Array(N), h = new Float32Array(N), foot = 0.68 * L;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + 0.5) * dx, y = (j + 0.5) * dx, spur = Math.abs(noise(x / (1.1 * H), y / (2.4 * H), 0.5, sd)) + 0.5 * Math.abs(noise(x / (0.45 * H), y / (2 * H), 0.5, sd + 1)), d = y - foot - 0.55 * H * (spur - 0.7) - 0.35 * H * noise(x / (4 * H), 0.5, 0.5, sd + 2), t = d / (1.75 * H); z[j * n + i] = H * (t <= 0 ? 0.03 * Math.exp(t * 3) : t < 1 ? 0.03 + 0.97 * (t < 0.72 ? 0.6 * (t / 0.72) ** 1.25 : 0.6 + 0.4 * (t - 0.72) / 0.28) : 1 + 0.01 * (t - 1)) + 0.012 * H * noise(x / (2 * H), y / (2 * H), 0.5, sd + 3); }
      // the failing mass: a spoon-shaped surface biting past the rim
      const cx = L * 0.5, cy = foot + 1.55 * H, A = 1.55 * H, B = 1.5 * H; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * n + i, x = (i + 0.5) * dx, y = (j + 0.5) * dx, w = 1 + 0.16 * noise(x / H, y / H, 0.5, sd + 4) + 0.07 * noise(x / (0.3 * H), y / (0.3 * H), 0.5, sd + 5), r = Math.hypot((x - cx) / A, (y - cy) / B) / w; if (r >= 1) continue; const cut = 0.12 * H + 0.88 * H * smooth(0.55, 1.02, r) * (y > cy ? 1 : 0.5) + 0.35 * H * Math.max(0, (y - cy) / B); if (cut < z[o]!) { h[o] = (z[o]! - cut) * 1.15; z[o] = cut; } }
      const t = flow(z, h, n, dx, s.g, s.mu, 13 * Math.sqrt(H / s.g)); console.log(`flow rested after ${t.toFixed(0)} s`); const o = new Float32Array(2 * N); o.set(z); o.set(h, N); return o; });
    this.z = new Tile(a.subarray(0, n * n), n, dx, false); this.h = new Tile(a.subarray(n * n), n, dx, false); this.top = 1.12 * H + 30;
  }
  /** A slope is one-sided: past its top only the plateau goes on, past its foot only the plain. */
  private home(x: number, y: number): void { past({ size: this.L, low: [0.45 * this.L, 0.2 * this.L], high: [0.45 * this.L, 0.04 * this.L], seed: this.s.seed }, x, y); }
  dress?: Dress;
  height(X: number, Y: number, fp: number): number {
    this.home(X, Y); const x = home.x, y = home.y, H = this.s.H, s = this.s.seed, d = Math.max(0, this.h.at(x, y, fp)), on = smooth(0.004 * H, 0.03 * H, d), z = this.z.at(x, y, fp), e = 0.02 * H, st = sat(Math.abs(this.z.at(x, y + e, e) - this.z.at(x, y - e, e)) / (2 * e) * 1.4); let h = z + d;
    // blocks and furrows along the run on the debris; ribs on the scar and the standing slope
    for (const l0 of [0.12, 0.05, 0.022, 0.009, 0.004, 0.0017, 0.0007]) { const l = l0 * H, w = shown(l, fp); if (w <= 0) break; const n1 = Math.abs(noise(x / l, y / (l * (l0 > 0.02 ? 4.5 : 1.6)), 0.5, s + 20 + l0 * 1e4)), n2 = Math.abs(noise(x / l, y / (l * 1.4), 0.5, s + 21 + l0 * 1e4)); const big = l0 > 0.02 ? 0.035 + 0.06 * sat(0.5 + 0.7 * noise(x / (0.5 * H), y / (0.8 * H), 0.5, s + 19)) : 0.11; h += w * l * (big * on * (0.8 - n1) + 0.17 * (1 - on) * st * (n2 - 0.8) + 0.012 * (n2 - 0.8)); }
    if (this.dress && fp < 1.5) { floorAt(this.dress.floor!, X, Y, st, 0, fp); h += open.h; } return h + 10;
  }
  stones(x: number, y: number): number { this.home(x, y); x = home.x; y = home.y; return 0.6 + 5 * smooth(0.004 * this.s.H, 0.02 * this.s.H, this.h.at(x, y, 4)); }
  look(X: number, Y: number, z: number, steep: number, fp: number, o: Look): void {
    this.home(X, Y); const x = home.x, y = home.y, H = this.s.H, s = this.s.seed, d = this.h.at(x, y, fp), on = smooth(0.003 * H, 0.02 * H, d), m = mottle(x, y, 0.2 * H, fp, s + 40), bed = noise(x / (4 * H), y / (4 * H), z / (0.045 * H), s + 41);
    if (this.s.world === 'mars') { o.put('marsRock', 1); o.put('marsDust', sat(smooth(0.95, 0.45, steep) * (0.85 - 0.2 * on + 0.2 * m) + 0.25 + 0.2 * bed)); o.soil = true; o.rough = 0.05; o.mul = 1 + 0.06 * m; return; }
    o.put('limestone', 1); o.put('shale', 0.5 + 0.35 * bed); const veg = (1 - on) * smooth(0.95, 0.5, steep); o.put('dryGrass', veg * sat(0.75 + 0.25 * m)); o.put('forest', veg * smooth(0.2, 0.9, m + 0.4 * noise(x / 30, y / 30, 0.5, s + 42)) * 0.8); o.put('gravel', on * 0.85); o.put('soil', on * sat(0.3 + 0.2 * m)); o.mul = 1 + 0.06 * m; o.rough = 0.06;
  }
}
