// source: cloud/buildings 18d744f11 planet-wind/wind.ts
import { type Vector3, clamp, cross, dot, hash4, mix, noise, noiseGradient, Rand, sat, scale, smooth, unit } from '../../../land/terrain-processes/planet-surfaces/core.ts';
import { type Weather, type WeatherState, SeededWeather, weatherState } from './weather.ts';
import type { Page } from './terrain.ts';

import { type WindBody, engineSpeed } from './body.ts';
export { type WindBody, BODIES, density, engineSpeed } from './body.ts';

export interface Ground { height(d: Vector3, texel: number): number; rough?(d: Vector3): number }

export interface WindOut {
  v: Vector3;
  mean: Vector3; gust: Vector3;
  U10: number; ustar: number; z0: number;
  stab: number; depth: number;
  left: number;
  pool: number; sea: number;
}
export const windOut = (): WindOut => ({
  v: [0, 0, 0], mean: [0, 0, 0], gust: [0, 0, 0], U10: 0, ustar: 0, z0: 1e-4, stab: 0, depth: 900, left: 0, pool: 0, sea: 1,
});

const KAPPA = 0.4;
// source: Charnock 0.014 + smooth flow (10 m wind)
export function drag(U10: number, g: number, nu: number, land = 0): { ustar: number; z0: number } {
  let us = 0.035 * U10 + 1e-5, z0 = land;
  for (let i = 0; i < 8; i++) {
    if (!land) z0 = Math.min(0.014 * us * us / g + 0.11 * nu / us, 0.0033);
    us = KAPPA * U10 / Math.log(10 / z0 + 1);
  }
  return { ustar: us, z0 };
}
export function psiM(z: number, invL: number): number {
  const s = z * invL;
  if (s >= 0) return -5 * Math.min(s, 1);
  const x = (1 - 16 * Math.max(s, -5)) ** 0.25;
  return 2 * Math.log((1 + x) / 2) + Math.log((1 + x * x) / 2) - 2 * Math.atan(x) + Math.PI / 2;
}
export function profile(z: number, ustar: number, z0: number, invL: number, depth: number): number {
  const h = 0.1 * depth, y = Math.min(z, h);
  const s = ustar / KAPPA * Math.max(Math.log((y + z0) / z0) - psiM(y, invL), 0);
  if (z <= h) return s;
  const q = Math.min((z - h) / (depth - h), 1);
  return s + ustar / KAPPA * 0.1 * 9 * 0.35 * (1 - (1 - q) ** 2);
}

// source: Kaimal neutral wind spectrum
export function kaimal(a: number, b: number, z: number): number {
  const F = (l: number) => 105 / 33 * 1.5 * (1 - (1 + 33 * z / l) ** (-2 / 3));
  return Math.max(0, F(a) - F(b));
}

const TC = new Int32Array(12), TW = new Float64Array(4), TG = new Float64Array(12);
function tetra(x: number, y: number, z: number): void {
  const s = (x + y + z) / 3, i = Math.floor(x + s), j = Math.floor(y + s), k = Math.floor(z + s);
  const t = (i + j + k) / 6, a = x - i + t, b = y - j + t, c = z - k + t;
  const i1 = a >= b && a >= c ? 1 : 0, j1 = b > a && b >= c ? 1 : 0, k1 = 1 - i1 - j1;
  const lo = a < b && a < c ? 0 : b <= a && b < c ? 1 : 2;
  TC[0] = i; TC[1] = j; TC[2] = k; TC[3] = i + i1; TC[4] = j + j1; TC[5] = k + k1;
  TC[6] = i + (lo ? 1 : 0); TC[7] = j + (lo === 1 ? 0 : 1); TC[8] = k + (lo === 2 ? 0 : 1);
  TC[9] = i + 1; TC[10] = j + 1; TC[11] = k + 1;
  let S = 0;
  for (let n = 0; n < 4; n++) {
    const u = (TC[3 * n]! + TC[3 * n + 1]! + TC[3 * n + 2]!) / 6;
    const X = x - TC[3 * n]! + u, Y = y - TC[3 * n + 1]! + u, Z = z - TC[3 * n + 2]! + u;
    const f = Math.max(0, 0.6 - X * X - Y * Y - Z * Z), w = f * f * f;
    TW[n] = w; TG[3 * n] = -6 * f * f * X; TG[3 * n + 1] = -6 * f * f * Y; TG[3 * n + 2] = -6 * f * f * Z; S += w * w;
  }
  const r = 1 / Math.sqrt(S); let gx = 0, gy = 0, gz = 0;
  for (let n = 0; n < 4; n++) { gx += TW[n]! * TG[3 * n]!; gy += TW[n]! * TG[3 * n + 1]!; gz += TW[n]! * TG[3 * n + 2]!; }
  for (let n = 0; n < 4; n++) {
    const w = TW[n]!;
    for (let c2 = 0; c2 < 3; c2++) {
      TG[3 * n + c2] = r * TG[3 * n + c2]! - w * r * r * r * (c2 === 0 ? gx : c2 === 1 ? gy : gz);
    }
    TW[n] = w * r;
  }
}
const corner = (i: number, j: number, k: number, S: number): Vector3 => {
  const u = (i + j + k) / 6;
  return [(i - u) * S, (j - u) * S, (k - u) * S];
};

const LONG = 3;
interface Patch { ax: Vector3; ay: Vector3; U: number }

export class Wind {
  b: WindBody; seed: number; speed: number; weather: Weather; ground: Ground | null; page: Page | null = null;
  private patches = new Map<string, Patch>(); private st: WeatherState = weatherState();
  constructor(b: WindBody, seed: number, weather?: Weather, ground?: Ground) {
    this.b = b; this.seed = seed; this.speed = b.mean ?? engineSpeed(b);
    this.weather = weather ?? new SeededWeather(b, seed); this.ground = ground ?? null;
  }

  mean(d: Vector3, t: number, o: WindOut = windOut()): WindOut {
    const s = this.weather.at(d, t, this.st), b = this.b, h = this.ground ? this.ground.height(d, 2000) : -4000;
    o.sea = this.ground ? 1 - smooth(-2, 6, h) : 1;
    const rough = this.ground?.rough?.(d) ?? b.rough; let v = s.v, U = Math.hypot(v[0], v[1], v[2]);
    if (o.sea < 1) { const k = mix(0.62, 1, o.sea); v = scale(v, k); U *= k; }
    if (this.page) {
      const q = this.page.read(d);
      if (q) {
        const w = q.w, e = this.page.vec(q.x, q.y);
        v = [mix(v[0], e[0], w), mix(v[1], e[1], w), mix(v[2], e[2], w)];
        U = Math.hypot(v[0], v[1], v[2]);
      }
    }
    const pl = this.pools(d, t, v, s.wet, o); v = pl; U = Math.hypot(v[0], v[1], v[2]);
    const D = drag(Math.max(U, 0.05), b.g, b.nu, o.sea > 0.5 ? 0 : rough), dT = s.dT + 3 * o.pool * o.sea;
    o.ustar = D.ustar; o.z0 = D.z0; o.U10 = U; o.depth = s.depth;
    o.stab = clamp(-KAPPA * b.g * dT / b.T * 0.4 / Math.log(10 / 1e-4) / (D.ustar * D.ustar + 1e-4) * KAPPA, -0.1, 0.05);
    o.mean = v; o.v = v; o.gust = [0, 0, 0]; o.left = 0; return o;
  }

  at(d: Vector3, z: number, t: number, texel = 1, o: WindOut = windOut(), rise = false): WindOut {
    this.mean(d, t, o);
    const U = Math.max(o.U10, 1e-3);
    const k = profile(z, o.ustar, o.z0, o.stab, o.depth) / Math.max(profile(10, o.ustar, o.z0, o.stab, o.depth), 1e-6);
    const turn = -0.3 * sat(z / o.depth) * Math.sign(this.b.spin * d[2]) * smooth(0, 0.15, Math.abs(d[2]));
    const m = o.mean, sd = cross(d, m), c = Math.cos(turn), s = Math.sin(turn);
    o.mean = [k * (m[0] * c + sd[0] * s), k * (m[1] * c + sd[1] * s), k * (m[2] * c + sd[2] * s)];
    this.gusts(d, z, t, texel, o, rise);
    o.v = [o.mean[0] + o.gust[0], o.mean[1] + o.gust[1], o.mean[2] + o.gust[2]]; void U; return o;
  }

  gusts(d: Vector3, z: number, t: number, texel: number, o: WindOut, rise = false): void {
    const R = this.b.R, zz = Math.max(z, 2), p: Vector3 = scale(d, R + z), h = o.depth;
    const g = o.gust = [0, 0, 0] as Vector3; o.left = 0;
    const heat = o.stab < 0 ? Math.cbrt(1 - h * o.stab / 24) : Math.max(0.6, 1 - 6 * o.stab);
    let l = 2 * this.b.depth;
    for (let q = 0; q < 14 && l > 4; q++, l /= 2) {
      // source: Kaimal spectrum
      const v2 = o.ustar * o.ustar * (kaimal(l / 1.41, l * 1.41, Math.min(zz, 0.1 * h)) + (q < 2 ? 0.55 : 0)) * heat * heat;
      const vis = smooth(1.5, 3, l / texel), sig = Math.sqrt(v2);
      if (vis < 1) o.left += (1 - vis * vis) * v2; if (vis <= 0) continue;
      const across = l / 2, S = across * LONG * 5, life = 3 * l / (0.09 * this.speed), H = life / 2;
      const k0 = Math.floor(t / H), uc = 1 + 0.25 * sat(l / this.b.depth);
      for (let e = 0; e < 2; e++) {
        const id = k0 - e, age = t - id * H, we = Math.sin(Math.PI * age / life); if (we < 1e-3) continue;
        tetra(p[0] / S, p[1] / S, p[2] / S);
        const W = [TW[0]!, TW[1]!, TW[2]!, TW[3]!], G = Array.from(TG), C = Array.from(TC);
        for (let n = 0; n < 4; n++) {
          if (W[n]! < 1e-4) continue;
          const i = C[3 * n]!, j = C[3 * n + 1]!, k = C[3 * n + 2]!, c = corner(i, j, k, S);
          const P = this.patch(c, q, id, (id + 1) * H, i, j, k);
          const rx = p[0] - c[0], ry = p[1] - c[1], rz = p[2] - c[2];
          const sd = hash4(i, j, k, this.seed * 31 + q * 977 + id);
          const X = (rx * P.ax[0] + ry * P.ax[1] + rz * P.ax[2] - P.U * uc * age) / (across * LONG) + (sd & 1023);
          const Y = (rx * P.ay[0] + ry * P.ay[1] + rz * P.ay[2]) / across + ((sd >>> 10) & 1023);
          const Z = 0.8 * age / life + (sd >>> 20);
          const amp = sig * vis * we * across / 2.6, psi = noise(X, Y, Z, 911 + q);
          const gx = W[n]! * noiseGradient[0] / (across * LONG), gy = W[n]! * noiseGradient[1] / across;
          const vx: Vector3 = [
            P.ax[0] * gx + P.ay[0] * gy + psi * G[3 * n]! / S,
            P.ax[1] * gx + P.ay[1] * gy + psi * G[3 * n + 1]! / S,
            P.ax[2] * gx + P.ay[2] * gy + psi * G[3 * n + 2]! / S,
          ], cr = cross(vx, d);
          g[0] += amp * cr[0]; g[1] += amp * cr[1]; g[2] += amp * cr[2];
          if (rise) {
            const eps = 0.06, f = (a: number, b: number) => noise(X * LONG + a, Y + b, Z, 417 + q), c0 = f(0, 0);
            const gxx = noiseGradient[0] / across, gyy = noiseGradient[1] / across;
            const lap = (f(eps, 0) + f(-eps, 0) + f(0, eps) + f(0, -eps) - 4 * c0) / (eps * eps * across * across);
            const D = z * Math.exp(-z / l), Dp = (1 - z / l) * Math.exp(-z / l);
            const am = 0.35 * sig * vis * we * across / 2.6 * W[n]!, nd = dot(P.ax, d) * gxx + dot(P.ay, d) * gyy;
            for (let a = 0; a < 3; a++) g[a]! += am * (Dp * (P.ax[a]! * gxx + P.ay[a]! * gyy - nd * d[a]!) - D * lap * d[a]!);
          }
        }
      }
    }
    o.left = Math.sqrt(o.left);
  }
  private patch(c: Vector3, q: number, id: number, tm: number, i: number, j: number, k: number): Patch {
    const key = `${q},${id},${i},${j},${k}`; let P = this.patches.get(key); if (P) return P;
    const u = unit(c), s = this.weather.at(u, tm, weatherState()); let v = s.v;
    if (this.page) {
      const r = this.page.read(u);
      if (r) { const e = this.page.vec(r.x, r.y); v = [mix(v[0], e[0], r.w), mix(v[1], e[1], r.w), mix(v[2], e[2], r.w)]; }
    }
    const U = Math.hypot(v[0], v[1], v[2]), ax = U > 1e-6 ? scale(v, 1 / U) : unit(cross(u, [0.3, 0.2, 0.9]));
    P = { ax, ay: cross(u, ax), U }; if (this.patches.size > 60000) this.patches.clear(); this.patches.set(key, P); return P;
  }

  extraPools: { c: Vector3; born: number; life: number; jump: number; reach: number }[] = [];
  private pools(d: Vector3, t: number, v0: Vector3, wet: number, o: WindOut): Vector3 {
    const R = this.b.R; let v: Vector3 = [v0[0], v0[1], v0[2]]; o.pool = 0;
    const one = (c: Vector3, age: number, life: number, jump: number, reach: number, sd: number) => {
      const x: Vector3 = [d[0] * R - c[0], d[1] * R - c[1], d[2] * R - c[2]], a = age / life;
      if (a <= 0 || a >= 1) return;
      const f = Math.sqrt(a), r0 = reach * f, dr = dot(x, d);
      x[0] -= dr * d[0]; x[1] -= dr * d[1]; x[2] -= dr * d[2];
      const r = Math.hypot(x[0], x[1], x[2]); if (r > 1.6 * r0 + 3000) return;
      const lob = 1 + 0.10 * noise(x[0] / r0 * 2.2 + sd, x[1] / r0 * 2.2, x[2] / r0 * 2.2 + 3 * a, 53)
        + 0.035 * noise(x[0] / r0 * 8 + sd, x[1] / r0 * 8, x[2] / r0 * 8 + 9 * a, 54);
      const s = r0 * lob - r, wd = 90 + 0.004 * r0, inside = smooth(-wd, wd, s), str = jump * (1 - a) ** 0.7;
      const sp = str * inside * Math.min(1, r / (0.35 * r0)) * (0.55 + 0.45 * Math.exp(-Math.max(s, 0) / (0.18 * r0 + 300)));
      v = [v[0] + sp * x[0] / (r + 1), v[1] + sp * x[1] / (r + 1), v[2] + sp * x[2] / (r + 1)];
      o.pool = Math.max(o.pool, inside * (1 - a));
    };
    for (const e of this.extraPools) one([e.c[0] * R, e.c[1] * R, e.c[2] * R], t - e.born, e.life, e.jump, e.reach, 5.5);
    if (wet > 0.02) {
      const S = 9.5e4, life = 9000, H = life / 2, k0 = Math.floor(t / H);
      const I = Math.floor(d[0] * R / S), J = Math.floor(d[1] * R / S), K = Math.floor(d[2] * R / S);
      const sp = (this.b.mean ?? this.speed) / 6.6;
      const dr = Math.min(1, 0.7 * 4.5e4 / (life * Math.hypot(v0[0], v0[1], v0[2]) + 1));
      for (let n = 0; n < 27; n++) {
        const i = I + n % 3 - 1, j = J + (n / 3 | 0) % 3 - 1, k = K + (n / 9 | 0) - 1;
        if (Math.abs(Math.hypot(i + 0.5, j + 0.5, k + 0.5) * S - R) > S / 2) continue;
        for (let e = 0; e < 2; e++) {
          const sd = new Rand(hash4(i, j, k, this.seed * 7 + (k0 - e) * 131)); if (sd.u() > wet) continue;
          const u = unit([i + sd.u(), j + sd.u(), k + sd.u()]), age = t - (k0 - e) * H;
          const cx = u[0] * R + v0[0] * age * dr, cy = u[1] * R + v0[1] * age * dr, cz = u[2] * R + v0[2] * age * dr;
          one([cx, cy, cz], age, life * (0.6 + 0.4 * sd.u()), (3 + 9 * sd.u()) * sp, 1e4 + 2e4 * sd.u(), sd.u() * 50);
        }
      }
    }
    return v;
  }
}
export function eastNorth(d: Vector3): [Vector3, Vector3] { const e = unit([-d[1], d[0] + 1e-12, 0]); return [e, cross(d, e)]; }
export const lonlat = (lon: number, lat: number): Vector3 => { const o = lon * Math.PI / 180, a = lat * Math.PI / 180; return [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)]; };
