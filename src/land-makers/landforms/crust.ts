// Ground moved by the crust and worn while it moves: rifts, and belts of folded beds. Faults and folds are ours;
// the wearing is planet-land's river solver, so valleys, facets and fans follow from the movement.
import { Rand, noise, sat, shown, smooth } from '../planet-surfaces/core.ts';
import { type Bed, column } from '../planet-land/beds.ts';
import { gullies } from '../planet-land/detail.ts';
import { Solver, regular } from '../planet-land/solve.ts';
import { at as home, past } from '../terrain/edge.ts';
import { floorAt, top as open } from '../terrain/floor.ts';
import { DUSTY, type Dress, type Ground, type Look, mottle } from './scene.ts';
import { keep } from './store.ts';
import { Tile } from './tile.ts';

export interface Fault { x: number; y: number; /** half length */ L: number; /** greatest throw, m */ D: number; /** which side goes up: +1 east */ up: number; bow: number; s: number }
/** Throw along a fault: a flattened ellipse, zero at the tips (displacement to length near 0.03 to 0.06 for linked, grown faults). */
export const throwAt = (f: Fault, y: number) => { const q = (y - f.y) / f.L; return Math.abs(q) >= 1 ? 0 : f.D * (1 - q * q) ** 1.6; };
const trace = (f: Fault, y: number) => f.x + f.bow * ((y - f.y) / f.L) ** 2 + 420 * noise(y / 5200, f.s, 0.5, 77) + 130 * noise(y / 1300, f.s, 0.5, 78);
/** Height given by all faults: the raised side stands up at the trace and bends back down over tens of km. */
export function lifted(fs: Fault[], x: number, y: number, bend = 15000): number { let h = 0; for (const f of fs) { const t = throwAt(f, y); if (!t) continue; const d = (x - trace(f, y)) * f.up; h += d > 0 ? t * smooth(0, 160, d) * Math.exp(-d / bend) : -0.07 * t * Math.exp(d / (bend * 0.35)); } return h; }
/** Two walls of linked segments facing each other, a few small faults between. Neighbouring segments overlap: the ramps between them carry the rivers in. */
export function rift(L: number, seed: number): Fault[] {
  const r = new Rand(seed), o: Fault[] = [], W = 0.30 * L; let k = 0;
  for (const side of [-1, 1]) for (let y = -0.1 * L + (side > 0 ? 0.16 * L : 0), i = 0; y < 1.15 * L; i++) { const h = L * (0.2 + 0.09 * r.u()); o.push({ x: 0.5 * L + side * (W / 2 + (i % 2 ? 0.045 : -0.02) * L), y: y + h, L: h, D: (side < 0 ? 1500 : 850) * (0.8 + 0.4 * r.u()), up: side, bow: side * 900, s: ++k * 3.7 }); y += 1.72 * h; }
  for (let i = 0; i < 9; i++) o.push({ x: L * (0.38 + 0.24 * r.u()), y: L * r.u(), L: L * (0.05 + 0.07 * r.u()), D: 60 + 150 * r.u(), up: r.u() < 0.5 ? -1 : 1, bow: 200 * r.n(), s: ++k * 3.7 });
  for (let i = 0; i < 8; i++) { const e = r.u() < 0.5 ? -1 : 1; o.push({ x: 0.5 * L + e * L * (0.2 + 0.2 * r.u()), y: L * r.u(), L: L * (0.08 + 0.09 * r.u()), D: 120 + 260 * r.u(), up: e, bow: 200 * r.n(), s: ++k * 3.7 }); } return o;
}
/** Whale-backed folds side by side, dying out along their length: height of a marker bed. */
export function folds(x: number, y: number, seed: number): number {
  const w = x / 8200 + 0.55 * noise(x / 40000, y / 26000, 0.5, seed) + 0.12 * noise(x / 9000, y / 14000, 0.5, seed + 1), i = Math.floor(w), t = w - i, a = 0.55 + 0.75 * noise(i * 7.3 + 0.5, y / 16000, 0.5, seed + 2), b = 0.55 + 0.75 * noise((i + 1) * 7.3 + 0.5, y / 16000, 0.5, seed + 2), m = Math.max(0.05, a * (1 - smooth(0.2, 0.8, t)) + b * smooth(0.2, 0.8, t)), c = Math.cos(2 * Math.PI * t); return 950 * m * (c > 0 ? c ** 0.8 : -((-c) ** 1.2) * 0.8);
}
export interface CrustSpec { kind: 'rift' | 'folds'; seed: number; n?: number; dx?: number; /** length of the wearing in solver time */ time: number; column: number }
export class Crust implements Ground {
  steep = true; dress: Dress; air = { ...DUSTY, mie: 1.4e-5 }; z: Tile; F: Tile; w: Tile; q: CrustSpec; top: number; L: number; beds: Bed[]; base: number;
  constructor(q: CrustSpec) {
    this.dress = { rock: { bed: 17, joint: 30, massive: 0.2, relief: 0.3, stain: 0, seed: q.seed + 90 }, floor: { stone: 1, cover: 0.3, sharp: 0.6, wash: 320, shrub: 0.6, shrubs: 0.2, tuft: 0.2, rough: 0.05, seed: q.seed + 200 }, loose: (_x, _y, st) => smooth(0.7, 0.25, st), stone: [['gravel', 0.6]], sand: [['sand', 0.3]] };
    const n = q.n ?? 512, dx = q.dx ?? 75, N = n * n, L = this.L = n * dx, s = q.seed; this.q = q; this.beds = column(q.column).beds; this.base = 900; const beds = this.beds, base = this.base;
    const soft = (c: number) => { let i = 0; const u = ((c % 3072) + 3072) % 3072; while (i < beds.length - 1 && beds[i]!.top < u) i++; return beds[i]!.hard; };
    const a = keep(`crust2-${q.kind}-${s}-${q.column}-${q.time}-${n}-${dx}`, () => {
      const h = new Float64Array(N), G = new Float32Array(N), fix = new Uint8Array(N), K = new Float32Array(N), U = new Float32Array(N), fs = q.kind === 'rift' ? rift(L, s) : [], zero = new Float32Array(N);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * n + i, x = (i + 0.5) * dx, y = (j + 0.5) * dx, e = Math.min(i, j, n - 1 - i, n - 1 - j), rough = 30 * noise(x / 6000, y / 6000, 0.5, s + 5) + 12 * noise(x / 1500, y / 1500, 0.5, s + 6) + 4 * noise(x / 300, y / 300, 0.5, s + 7); K[o] = q.kind === 'rift' ? 1 : 1.6;
        if (q.kind === 'rift') { G[o] = lifted(fs, x, y); h[o] = 60 + rough; const mid = Math.abs(x - 0.5 * L - 0.025 * L * noise(y / 14000, 0.5, 0.5, s + 8)); fix[o] = e === 0 ? 2 : mid < 0.012 * L * (1 + 0.8 * noise(y / 9000, 3.5, 0.5, s + 9)) ? 1 : 0; if (fix[o] === 1) h[o] = -10; }
        else { G[o] = folds(x, y, s); h[o] = 100 + rough * 2 + 0.004 * y; U[o] = 0; fix[o] = e === 0 ? (j === 0 ? 1 : 2) : 0; if (j === 0) h[o] = 0; } }
      const run = new Float32Array(N).fill(dx * dx * 0.5), limit = new Float32Array(N).fill(0.75), net = regular(n, n, (i, j) => dx * Math.hypot(i, j)), steps = 50, dt = q.time / steps, lift = q.kind === 'folds' ? 1500 : 0;
      const so = new Solver(net, { h, U: zero, K, run, kappa: null, limit, fix, bed: (i, z) => { const c = q.kind === 'folds' ? soft(base + z - G[i]! * 1) : soft(base + z - G[i]!); return c < 0.5 ? 2.6 : c < 0.9 ? 0.55 : 0.28; } }, 3, q.kind === 'rift' ? 1.1 : 0.4);
      // faults slip and folds rise a little each step while the rivers keep cutting; the marker bed rises with them
      const full = G.slice(); G.fill(0); for (let k = 0; k < steps; k++) { for (let i = 0; i < N; i++) if (!fix[i]) { const d = q.kind === 'rift' ? full[i]! / steps : (full[i]! * 0.55 + lift) / steps; h[i]! += d; G[i]! += q.kind === 'rift' ? full[i]! / steps : (full[i]! + lift) / steps; U[i] = d / dt; } for (let r = 0; r < 2; r++) { so.route(); so.f.U = U; so.gather(null, null); so.f.U = zero; so.erode(dt / 2, 0.4); } }
      so.soften(1, 40); const o = new Float32Array(3 * N); for (let i = 0; i < N; i++) { o[i] = h[i]!; o[N + i] = G[i]!; o[2 * N + i] = so.A[i]! / run[0]!; } return o; });
    this.z = new Tile(a.subarray(0, N), n, dx, false); this.F = new Tile(a.subarray(N, 2 * N), n, dx, false); this.w = new Tile(a.subarray(2 * N), n, dx, false); let m = 0; for (let i = 0; i < N; i++) m = Math.max(m, a[i]!); this.top = m + 160;
  }
  /** Place in the map that stands for (x, y). The solver holds its outermost rows at base level, so the last twelve cells are never shown. */
  private home(x: number, y: number): void { const m = 12 * this.z.dx; past({ size: this.L - 2 * m, seed: this.q.seed }, x - m, y - m); home.x += m; home.y += m; }
  private bed(x: number, y: number, z: number): Bed { let c = (this.base + z - this.F.at(x, y, 40)) % 3072; if (c < 0) c += 3072; for (const b of this.beds) if (c <= b.top) return b; return this.beds[0]!; }
  height(X: number, Y: number, fp: number): number {
    this.home(X, Y); const x = home.x, y = home.y, z = this.z.at(x, y, fp), e = 0.8 * this.z.dx; if (fp > 60) return z + 40; const gx = (this.z.at(x + e, y, e) - this.z.at(x - e, y, e)) / (2 * e), gy = (this.z.at(x, y + e, e) - this.z.at(x, y - e, e)) / (2 * e), st = Math.hypot(gx, gy); let h = z;
    if (st > 0.1) { h += gullies([x, y, 0], [0, 0, 1], [gx, gy, 0], 240, fp, 3, this.q.seed + 30, 1); if (fp < 30) { const u = (this.base + z - this.F.at(x, y, 40)) / 34, f = u - Math.floor(u); h += 11 * smooth(0.25, 0.6, st) * (smooth(0.2, 0.8, f) - f); } }
    for (const [l, a] of [[60, 1.5], [22, 0.6], [8, 0.22], [3, 0.08]] as const) { const w = shown(l, fp); if (w > 0) h += w * a * (0.3 + 2 * sat(st)) * noise(x / l, y / l, 0.5, this.q.seed + 40 + l); } if (fp < 1.5) { floorAt(this.dress.floor!, X, Y, st, 0, fp); h += open.h; } return h + 40;
  }
  look(X: number, Y: number, z: number, steep: number, fp: number, o: Look): void {
    this.home(X, Y); const x = home.x, y = home.y, s = this.q.seed, b = this.bed(x, y, z - 40), m = mottle(x, y, 900, fp, s + 50), thin = shown(30, fp) * noise(x / 400, y / 400, z / 12, s + 51), wash = smooth(20, 300, this.w.at(x, y, Math.max(fp, 40))), low = smooth(130, 20, z - 40);
    if (b.kind === 0) { o.put('shale', 1); o.put('soil', 0.35); } else if (b.kind === 1) { o.put('redRock', 1); o.put('sand', 0.45 - 0.35 * b.tint); } else if (b.kind === 2) o.put('limestone', 1); else o.put('basalt', 1);
    const loose = smooth(0.5, 0.12, steep); o.put('gravel', loose * 0.4); o.put('soil', loose * 0.35); o.put('sand', loose * wash * 0.5 * smooth(0.3, 0.05, steep));
    if (this.q.kind === 'rift') { o.put('sand', low * loose * 0.4); o.put('snow', smooth(8, -2, z - 40 + 3 * m) * 0.75); } o.put('dryGrass', loose * (1 - wash) * sat(0.3 + 0.35 * m)); o.put('forest', loose * 0.5 * smooth(0.8, 1.6, m + 0.6 * shown(30, fp) * noise(x / 30, y / 30, 0.5, s + 53))); o.mul = 1 + 0.08 * thin + 0.05 * m; o.rough = 0.06;
  }
}
