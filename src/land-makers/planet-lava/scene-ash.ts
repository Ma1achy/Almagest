// An ash column over a stratovolcano. The column is a crowd of rising puffs in closed form (place, seed, time): fast at the vent, slowing as it draws in air,
// spreading where it stops rising. Each puff is a ball eaten into billows by cell noise that rides with it. Rasterised to a grid, then lit and marched.
import { bil, fbm, mix, n3, rnd, ridge, sat, smooth, worley } from './fast.ts';
import { type Frame, type Grid, type Hit, type Lights, type View, type Vol, blocked, ground, irradiance, rows, setTop } from './trace.ts';
import { type Dome, galaxy, skyAt } from './sky.ts';
export interface AshSpec { seed: number; top: number; r0: number; spread: number; wind: number[]; vent: number; t: number; puffs: number; ext: number; /** Air drawn in as it rises: growth of its radius with height. */ grow?: number }
export interface Puff { x: number; y: number; z: number; r: number; k: number; s: number; roll: number }
/** Puffs in the air at time t. Rise follows z ~ age^0.75 (buoyant plume in still air) until it levels at `top`; radius = r0 + entrainment x height. */
export function puffs(a: AshSpec): Puff[] {
  const o: Puff[] = [], life = 420; for (let k = 0; k < a.puffs; k++) { const u = (j: number) => rnd(k, j, a.seed), age = ((u(1) * life + a.t) % life), q = age / life, gust = 1 + 0.16 * n3(0.5, (a.t - age) / 34, a.seed), z = a.top * 1.12 * Math.min(1, q * 1.55) ** 0.72 * gust, zz = Math.min(z, a.top * (0.93 + 0.16 * u(2))), over = Math.max(0, q * 1.55 - 0.85), R = a.r0 + (a.grow ?? 0.135) * zz * (1 + 0.25 * n3(1.5, zz / 900, a.seed)) + a.spread * over, th = 6.283 * u(3), rr = R * Math.sqrt(u(4)) * 0.92, lean = (zz / a.top) ** 1.7 + 0.9 * over; const hole = 0.42 + 0.62 * u(5) ** 1.5;
    o.push({ x: a.wind[0]! * lean + rr * Math.cos(th) + 0.10 * R * n3(zz / 700, a.t / 60, 2), y: a.wind[1]! * lean + rr * Math.sin(th), z: a.vent + zz + (over > 0 ? (u(6) - 0.5) * a.top * 0.10 : 0), r: Math.max(a.r0 * 0.75, (0.20 + 0.10 * hole) * R + 0.2 * a.r0) * (over > 0 ? 0.95 : 1.12), k: a.ext * (0.3 + 0.7 * Math.exp(-zz / (a.top * 0.8))), s: k, roll: age }); } return o;
}
export function fill(a: { v: Vol; P: Puff[]; spec: AshSpec; gs: Grid[] }, k0: number, k1: number): void {
  const { v, P, spec } = a, c = v.dx, zl = v.z0 + k0 * c, zh = v.z0 + k1 * c, near = P.filter(p => p.z + p.r * 1.5 > zl && p.z - p.r * 1.5 < zh), nb = 24, bx = Math.ceil(v.nx / nb), by = Math.ceil(v.ny / nb), B: Puff[][] = Array.from({ length: bx * by }, () => []);
  for (const p of near) { const i0 = Math.max(0, Math.floor((p.x - p.r * 1.45 - v.x0) / c / nb)), i1 = Math.min(bx - 1, Math.floor((p.x + p.r * 1.45 - v.x0) / c / nb)), j0 = Math.max(0, Math.floor((p.y - p.r * 1.45 - v.y0) / c / nb)), j1 = Math.min(by - 1, Math.floor((p.y + p.r * 1.45 - v.y0) / c / nb)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) B[j * bx + i]!.push(p); }
  for (let k = k0; k < k1; k++) for (let j = 0; j < v.ny; j++) for (let i = 0; i < v.nx; i++) {
    const L = B[((j / nb) | 0) * bx + ((i / nb) | 0)]!, x = v.x0 + (i + 0.5) * c, y = v.y0 + (j + 0.5) * c, z = v.z0 + (k + 0.5) * c; let e = 1.6, d2 = 1.6, K = 0, S = 0, R = 1, pr: Puff | null = null;
    for (const p of L) { const X = x - p.x, Y = y - p.y, Z = (z - p.z) * 1.08, d = Math.sqrt(X * X + Y * Y + Z * Z) / p.r; if (d < e) { d2 = e; e = d; K = p.k; S = p.s; R = p.r; pr = p; } else if (d < d2) d2 = d; }
    let rho = 0; if (pr) { e -= 0.10 * Math.max(0, 0.35 - (d2 - e)) / 0.35;       // neighbours merge a little
      if (e < 0.55) rho = K; else if (e < 1.45) { // cauliflower: three sizes of bumps, each a cell noise turned outward, carried by the plume's own frame
        const h = z - spec.vent, q = pr.roll * 6, w = Math.max(90, R * 0.62), ux = (x - spec.wind[0]! * (h / spec.top) ** 1.7), uy = (y - spec.wind[1]! * (h / spec.top) ** 1.7), uz = z - q * 0 - spec.t * 18; const b1 = 1 - worley(ux / w, uy / w, uz / w, 3), b2 = 1 - worley(ux / w * 2.3 + b1, uy / w * 2.3, uz / w * 2.3, 5), b3 = 1 - worley(ux / w * 5.1, uy / w * 5.1 + b2, uz / w * 5.1, 7), b4 = c < 30 ? 1 - worley(ux / w * 11, uy / w * 11, uz / w * 11, 9) : 0.4; const s = e + 0.42 - (0.52 * b1 + 0.27 * b2 + 0.14 * b3 + 0.08 * b4); const soft = 0.035 + 0.05 * sat(h / spec.top); rho = K * smooth(1.0 + soft - 0.2, 1.0 - soft - 0.2, s) * (0.75 + 0.5 * b2); } void S; }
    // fallout under the spreading cloud, downwind
    const h = z - spec.vent, dn = (x * spec.wind[0]! + y * spec.wind[1]!) / Math.hypot(spec.wind[0]!, spec.wind[1]!), cr = (-x * spec.wind[1]! + y * spec.wind[0]!) / Math.hypot(spec.wind[0]!, spec.wind[1]!); if (h < spec.top * 0.92 && dn > 0) { const wv = dn - (1 - h / spec.top) * 1500, f = smooth(200, 1500, wv) * smooth(6200, 2600, wv) * Math.exp(-((cr / (600 + 0.22 * wv)) ** 2)) * smooth(spec.top * 0.95, spec.top * 0.7, h); if (f > 0) rho += 2.2e-4 * f * (0.5 + 0.9 * sat(0.5 + fbm(dn - h * 0.35, cr, h * 0.12, 600, 5, 0.6, c))); }
    v.rho[(k * v.ny + j) * v.nx + i] = rho;
  }
}
export function bake(a: { g: Grid; seed: number }, j0: number, j1: number): void {
  const { g, seed } = a, c = g.size / g.n; for (let j = j0; j < j1; j++) for (let i = 0; i < g.n; i++) { const x = g.cx + (i + 0.5) * c - g.size / 2, y = g.cy + (j + 0.5) * c - g.size / 2, wx = x + 260 * fbm(x, y, seed, 2600, 5, 0.5, c), wy = y + 260 * fbm(x, y, seed + 9, 2600, 5, 0.5, c), r = Math.hypot(wx, wy), th = Math.atan2(wy, wx);
    const cone = 2350 * Math.exp(-((r / 3600) ** 1.02)), gul = smooth(250, 1500, r) * smooth(9000, 2500, r), rib = 1 - Math.abs(n3(Math.cos(th) * 5.5, Math.sin(th) * 5.5, r / 5200 + seed)) * 2.2, rib2 = 1 - Math.abs(n3(Math.cos(th) * 14, Math.sin(th) * 14, r / 2600 + seed)) * 2.2; let h = Math.min(cone, 2220 - 0.0 * r) + gul * (150 * rib + 65 * rib2) * (cone / 1500 + 0.12) + 38 * fbm(x, y, seed, 520, 7, 0.55, c) + 260 * Math.max(0, fbm(x, y, seed + 3, 11000, 7, 0.5, c)) * smooth(5000, 14000, r); h -= 190 * smooth(330, 120, r); g.h[j * g.n + i] = h; }
}
export interface AshArgs { key: string; gs: Grid[]; lights: Lights; vols: Vol[]; dome: Dome | null; night: number; cam: Pick<View, 'eye' | 'f' | 'r' | 'u' | 'tan'>; F: Frame; seed: number; haze?: { beta: number[]; H: number } }
const cache = new Map<string, View>(), E = new Float64Array(3);
export function make(A: AshArgs): View {
  const old = cache.get(A.key); if (old) return old; setTop(2600); const { gs } = A, S = A.dome?.sun ?? [0, 0, 0], sd = A.dome?.dir ?? [0, 0, 1], am = A.dome?.amb ?? [2.2e-4, 2.2e-4, 2.2e-4];
  const sky = (d: number[], o: Float32Array) => { if (A.dome) skyAt(A.dome, d, o); if (A.night) galaxy(d, o, A.night); }, height = (x: number, y: number, fp: number) => ground(gs, x, y) + (fp < 14 ? 7 * fbm(x, y, 3, 34, 7, 0.55, fp) + 3 * ridge(x, y, 6, 16, 5, 0.55, fp) : 0);
  const shade = (h: Hit, o: Float32Array) => { const v = 0.75 + 0.6 * sat(0.5 + fbm(h.x, h.y, h.z, 160, 8, 0.6, h.fp)), up = smooth(500, 1500, h.z + 260 * fbm(h.x, h.y, 5, 700, 5, 0.6, h.fp)), g = smooth(0.0, 0.5, fbm(h.x, h.y, 9, 900, 7, 0.6, h.fp) + 0.7 * h.nz - 0.45) * (1 - up), al = [mix(mix(0.075, 0.105, up), 0.045, g) * v, mix(mix(0.068, 0.096, up), 0.058, g) * v, mix(mix(0.060, 0.088, up), 0.026, g) * v];
    const cs = h.nx * sd[0]! + h.ny * sd[1]! + h.nz * sd[2]!, sun = S[1]! > 0 && cs > 0 && !blocked(gs, h.x, h.y, h.z + 2, sd[0]!, sd[1]!, sd[2]!, 2e4) ? cs : 0; irradiance(gs, A.lights, h.x, h.y, h.z, h.nx, h.ny, h.nz, h.r, 1, E); let t = 1; if (sun > 0) for (const V of A.vols) { let s = 0; for (let k = 0; k < 24; k++) { const q = (k + h.r) * 420, X = (h.x + sd[0]! * q - V.x0) / V.dx, Y = (h.y + sd[1]! * q - V.y0) / V.dx, Z = (h.z + sd[2]! * q - V.z0) / V.dx; if (X < 0 || Y < 0 || Z < 0 || X >= V.nx || Y >= V.ny || Z >= V.nz) continue; s += V.rho[((Z | 0) * V.ny + (Y | 0)) * V.nx + (X | 0)]! * 420; } t = Math.exp(-s); }
    for (let c = 0; c < 3; c++) o[c]! += al[c]! / Math.PI * (E[c]! + S[c]! * sun * t) + al[c]! * am[c]! * (0.5 + 0.5 * h.nz); };
  const v: View = { W: A.F.W, H: A.F.H, ...A.cam, gs, add: 9, far: 9e4, planetR: 6.4e6, height, shade, sky, vols: A.vols, haze: A.haze, volStep: 0.8 }; cache.set(A.key, v); return v;
}
export function strip(A: AshArgs, j0: number, j1: number): void { rows(make(A), A.F, j0, j1, A.seed); }
/** Branched stroke from a to b as segments [x,y,z,dx,dy,dz,radius]: midpoint kinks, side branches (shape OURS). */
export function stroke(a: number[], b: number[], r: number, seed: number, depth = 7, out: number[][] = [], branch = 2): number[][] {
  const go = (p: number[], q: number[], d: number, s: number) => { const l = Math.hypot(q[0]! - p[0]!, q[1]! - p[1]!, q[2]! - p[2]!); if (d === 0) { out.push([...p, q[0]! - p[0]!, q[1]! - p[1]!, q[2]! - p[2]!, r]); return; } const m = [0, 1, 2].map(i => (p[i]! + q[i]!) / 2 + (rnd(s, i, d) - 0.5) * l * 0.34); go(p, m, d - 1, s * 2 + 1); go(m, q, d - 1, s * 2 + 2); if (branch > 0 && d >= 3 && d <= 6 && rnd(s, 7, d) < 0.42) { const e = [0, 1, 2].map(i => m[i]! + (q[i]! - m[i]!) * 0.9 + (rnd(s, 10 + i, d) - 0.5) * l * 0.9); stroke(m, e, r * 0.45, s * 31 + d, d - 2, out, branch - 1); } }; go(a, b, depth, seed); return out;
}
void bil;
