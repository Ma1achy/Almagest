// Jets as thrown matter: many straight throws followed in closed form and summed on a gas grid. One law for a geyser, an ice-moon curtain,
// Io's umbrella and a nitrogen geyser; gravity, speed, spread, drag and wind are the only differences.
import { fbm, n3, rnd, sat, smooth } from '../planet-lava/fast.ts';
import type { Vol } from '../planet-lava/trace.ts';
export interface Throw { x: number; y: number; z: number; /** launch speed, m/s, and its share of scatter */ v: number; dv: number; /** half angle of the cone, rad */ cone: number; tilt?: [number, number]; /** size of the mouth, m */ r: number; /** column of extinction x area thrown each second, m2/s */ k: number; line?: [number, number] }
/** Sum of throws. drag: 1/s toward the wind; stop: height where the rise ends and the wind takes over (thin air), m. pulse: share of the supply that comes in bursts. */
export function jets(v: Vol, T: Throw[], g: number, o: { n?: number; seed?: number; wind?: number[]; drag?: number; stop?: number; pulse?: number; life?: number; steps?: number; /** For moving pictures: speed factor of what left the mouth this many seconds ago (0: nothing did). Each throw is then drawn where it is now, once. */ past?: (ago: number) => number; churnT?: number; ground?: (x: number, y: number) => number } = {}): void {
  const cell = v.dx * v.dx * v.dz, n = o.n ?? 60000, w = o.wind ?? [0, 0], R = v.rho; let s = (o.seed ?? 1) * 7919 | 0; const u = () => { s = Math.imul(s, 0x2c9277b5) + 0x3c6ef35f | 0; let h = s; h = Math.imul(h ^ (h >>> 16), 0x7feb352d); h = Math.imul(h ^ (h >>> 15), 0x4cf5ad43); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  for (const q of T) for (let i = 0; i < n; i++) {
    const a = 6.2832 * u(), th = q.cone * Math.sqrt(u()) , sp = q.v * (1 + q.dv * (2 * u() - 1)), rr = q.r * Math.sqrt(u()), b = 6.2832 * u(), l = u(); let vx = sp * (Math.sin(th) * Math.cos(a) + (q.tilt?.[0] ?? 0)), vy = sp * (Math.sin(th) * Math.sin(a) + (q.tilt?.[1] ?? 0)), vz = sp * Math.cos(th), x = q.x + rr * Math.cos(b) + (q.line ? q.line[0] * (l - 0.5) : 0), y = q.y + rr * Math.sin(b) + (q.line ? q.line[1] * (l - 0.5) : 0), z = q.z;
    const life = o.life ?? 2.02 * vz / g, ago = o.past ? u() * life : 0, fast = o.past ? o.past(ago) : 1; if (fast <= 0) continue; vx *= fast; vy *= fast; vz *= fast; const steps = o.steps ?? 90, dt = life / steps, t0 = u() * dt, weight = q.k * dt / n / cell * (1 + (o.pulse ?? 0) * 0); const age0 = u() * life; let age = t0; void age0; const once = !!o.past;
    for (let k = 0; k < steps; k++, age += dt) { if (once && age > ago + dt) break;
      if (o.stop !== undefined && z - q.z > o.stop) { vz = 0.0; vx += (w[0]! - vx) * Math.min(1, dt * 0.2); vy += (w[1]! - vy) * Math.min(1, dt * 0.2); x += vx * dt; y += vy * dt; } else { const f = o.drag ? Math.min(1, o.drag * dt) : 0; vx += (w[0]! - vx) * f; vy += (w[1]! - vy) * f; vz += (-g - (o.drag ? 0.0 : 0)) * dt; x += vx * dt; y += vy * dt; z += vz * dt; }
      if (z < q.z - 0.05 * Math.abs(q.z) - 1e9) break; const c = Math.floor((z - v.z0) / v.dz); if (o.ground && z < o.ground(x, y)) break; const A = Math.floor((x - v.x0) / v.dx), B = Math.floor((y - v.y0) / v.dx); if (A < 0 || B < 0 || c < 0 || A >= v.nx || B >= v.ny || c >= v.nz) continue;
      const puls = o.pulse ? 1 - o.pulse + 2 * o.pulse * smooth(-0.2, 0.35, n3(age * 9 / life, q.x * 0.37 + 3.1, (o.seed ?? 1))) : 1; if (once && age < ago) continue; R[(c * v.ny + B) * v.nx + A]! += once ? weight * steps * puls : weight * puls;
    }
  }
}
/** Blur and churn: rows of slabs. Copies through `src`. curl: strength of billows, l: their size, m. */
export function churn(a: { v: Vol; src: Float32Array; curl: number; l: number; t: number }, k0: number, k1: number): void {
  const { v, src } = a, nx = v.nx, ny = v.ny, m = nx * ny; for (let k = k0; k < k1; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let s = 0, w = 0; for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let e = -1; e <= 1; e++) { const X = i + e, Y = j + b, Z = k + c; if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= v.nz) continue; const q = (e ? 1 : 2) * (b ? 1 : 2) * (c ? 1 : 2); s += q * src[Z * m + Y * nx + X]!; w += q; }
    s /= w; if (s > 0 && a.curl) { const x = v.x0 + (i + 0.5) * v.dx, y = v.y0 + (j + 0.5) * v.dx, z = v.z0 + (k + 0.5) * v.dz; s *= Math.max(0, 1 + a.curl * 2.4 * fbm(x, y, z - a.t, a.l, 5, 0.6, v.dx)); } v.rho[k * m + j * nx + i] = s;
  }
}
void rnd; void sat;
