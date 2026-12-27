/**
 * The weather layer of a banded giant, solved once per planet on a sphere: flow.py of cloud/planet-giants, line by line. One moving layer over deep steady jets,
 *   q = lap(psi) - (psi - psi_deep) / Ld^2 + f,   Dq/Dt = storms - drag,
 * with Ld a set length, wider at the equator. q is carried by a semi-Lagrangian step (cubic, held between its neighbours); psi comes from q by a Fourier transform in
 * longitude and one tridiagonal solve a wavenumber. The zonal mean is pulled to the jets. APPROXIMATE: quasi-geostrophic, one layer. Metres, seconds, degrees where said.
 */
import { Dice } from './dice';
import { interp } from '../../../core/math/table';

export const DAY = 86400;
export type V3 = [number, number, number];
/** A spot: longitude, latitude (deg), half its height (m), how much longer than high, speed at its edge (m/s, + against the planet's turning), ring of the other sign about it. */
export type Vortex = readonly [lon: number, lat: number, half: number, long: number, speed: number, shield: number];
export interface Flow {
  name: string; R: number; spin: number;
  jets: readonly (readonly [lat: number, east: number])[];
  Ld: number; /** Days in which listed spots are pulled back to their tracks. */ hold: number;
  /** Births a day over the planet, sizes m, strength over f at 45 degrees, life in days, latitudes and their weights, share that turn the other way. */
  storms: number; stormR: readonly [number, number]; stormQ: number; stormLife: number; stormLat: readonly (readonly [number, number])[] | null; cyclones: number;
  vortices: Vortex[]; wakes: readonly (readonly [lon: number, spread: number, lat: number, spread: number, births: number])[];
  pull: number; drag: number; spinup: number; keep: number; seed: number; ny: number; dt: number; smooth: number;
}
export const flowOf = (name: string, R: number, spin: number, jets: Flow['jets'], more: Partial<Flow> = {}): Flow => ({ name, R, spin, jets, Ld: 1.6e6, hold: .5, storms: 30, stormR: [6e5, 1.4e6], stormQ: 1.2, stormLife: .8, stormLat: null, cyclones: .3, vortices: [], wakes: [], pull: 12, drag: 90, spinup: 30, keep: 9, seed: 5, ny: 1024, dt: 5400, smooth: .7, ...more });
const RAD = Math.PI / 180, rad = (x: number) => x * RAD, deg = (x: number) => x * (180 / Math.PI);
export const unit = (lon: number, lat: number): V3 => { const a = rad(lon), b = rad(lat); return [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)]; };
export const table = (t: readonly (readonly [number, number])[]) => { const a = t.map(p => p[0]), v = t.map(p => p[1]); return (x: number) => interp(x, a, v); };
/** Rounded down, for numbers of either sign. */
const mod = (a: number, m: number) => { const r = a % m; return r < 0 ? r + m : r; };

/** Two ghost rows over each pole and two ghost columns round the date line. */
export function pad(A: Float64Array | Float32Array, ny: number, nx: number, layers = 1): Float32Array | Float64Array {
  const W = nx + 4, out = A instanceof Float64Array ? new Float64Array((ny + 4) * W * layers) : new Float32Array((ny + 4) * W * layers), h = nx / 2;
  for (let j = -2; j < ny + 2; j++) { const over = j < 0 || j >= ny, y = j < 0 ? -1 - j : j >= ny ? 2 * ny - 1 - j : j; for (let i = -2; i < nx + 2; i++) { const x = mod(i + (over ? h : 0), nx); for (let c = 0; c < layers; c++) out[((j + 2) * W + i + 2) * layers + c] = A[(y * nx + x) * layers + c]!; } }
  return out;
}
/** Fourier transform of n numbers, a power of two, in place; sign -1 forward, 1 back without the 1 / n. */
function fourier(n: number) {
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), turn = new Uint32Array(n), bits = Math.log2(n);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= (i >> b & 1) << (bits - 1 - b); turn[i] = r; }
  return (re: Float64Array, im: Float64Array, sign: number) => {
    for (let i = 0; i < n; i++) { const j = turn[i]!; if (j > i) { let t = re[i]!; re[i] = re[j]!; re[j] = t; t = im[i]!; im[i] = im[j]!; im[j] = t; } }
    for (let s = 1; s < n; s *= 2) { const step = n / (2 * s); for (let k = 0; k < s; k++) { const c = cos[k * step]!, d = sign * sin[k * step]!; for (let i = k; i < n; i += 2 * s) { const j = i + s, x = re[j]! * c - im[j]! * d, y = re[j]! * d + im[j]! * c; re[j] = re[i]! - x; im[j] = im[i]! - y; re[i]! += x; im[i]! += y; } } }
  };
}
/** Degrees that held spots have moved east by t: slow, in closed form. Ovals of middle latitudes ride on a quarter of the jet there. */
export function drift(F: Flow, k: number, t: number): number {
  const [, la] = F.vortices[k]!, a = Math.abs(la), u = a > 80 ? 0 : a < 25 ? -3.5 : table(F.jets)(la) * .25;
  return (la < -80 ? -.12 : la > 80 ? .05 : 0) * t / DAY + deg(u * t / (F.R * Math.cos(rad(Math.min(a, 80)))));
}
/** Time, longitude, latitude, size, way, strength. */
export type Birth = readonly [t: number, lon: number, lat: number, r: number, way: number, much: number];
/** Births between two times. A generator for each day, so that any day can be made alone. */
export function births(F: Flow, t0: number, t1: number): Birth[] {
  const out: Birth[] = [], n = 360, L = Array.from({ length: n }, (_, i) => -89.5 + i * (179 / 359)), weight = F.stormLat ? table(F.stormLat) : () => 1, w = L.map(l => Math.cos(rad(l)) * weight(l)), all = w.reduce((a, b) => a + b, 0);
  let sum = 0; const share = w.map(x => (sum += x) / all);
  for (let d = Math.floor(t0 / DAY); d < Math.ceil(t1 / DAY); d++) {
    const g = new Dice(F.seed, d + 100000), count = g.count(F.storms);
    for (let i = 0; i < count; i++) { const u = Array.from({ length: 6 }, () => g.one()) as [number, number, number, number, number, number]; out.push([(d + u[4]) * DAY, u[1] * 360, interp(u[0], share, L), F.stormR[0] * (F.stormR[1] / F.stormR[0]) ** (u[2] ** 1.6), u[3] > F.cyclones ? 1 : -1, .5 + u[5]]); }
    for (const [lo, dlo, la, dla, rate] of F.wakes) for (let i = 0, m = g.count(rate); i < m; i++) { const u = Array.from({ length: 4 }, () => g.one()) as [number, number, number, number]; out.push([(d + u[0]) * DAY, lo + dlo * (2 * u[1] - 1), la + dla * (2 * u[2] - 1), F.stormR[0] * (1 + u[3]), g.one() > .5 ? 1 : -1, .8 + .5 * u[3]]); }
  }
  return out.filter(b => b[0] >= t0 && b[0] < t1);
}
type Row = [x: number, y: number, z: number, a: number, long: number, much: number, shield: number];

export class Solver {
  readonly ny: number; readonly nx: number; readonly dl: number; readonly lat: Float64Array; readonly u: Float64Array; readonly k2: Float64Array; readonly f: Float64Array; readonly psid: Float64Array; readonly q0: Float64Array; readonly births: Birth[];
  q: Float64Array; t = 0; private V: Float32Array | null = null; private readonly rows: Row[]; private readonly held: number[]; private readonly f45: number; private readonly fft: ReturnType<typeof fourier>;
  private readonly cosLon: Float64Array; private readonly sinLon: Float64Array; private readonly uAt: (lat: number) => number;
  constructor(readonly F: Flow) {
    const ny = this.ny = F.ny, nx = this.nx = 2 * ny, dl = this.dl = Math.PI / ny, lat = this.lat = Float64Array.from({ length: ny }, (_, j) => -Math.PI / 2 + (j + .5) * dl), R = F.R;
    this.fft = fourier(nx); this.cosLon = Float64Array.from({ length: nx }, (_, i) => Math.cos((i + .5) * dl)); this.sinLon = Float64Array.from({ length: nx }, (_, i) => Math.sin((i + .5) * dl));
    this.f = lat.map(l => 2 * F.spin * Math.sin(l)); this.k2 = lat.map(l => { const S = Math.sin(l) ** 2; return (S + .025) / (S + .15) / F.Ld ** 2; });
    const jet = table(F.jets), raw = lat.map(l => jet(deg(l))), w = F.smooth / deg(dl), m = Math.trunc(4 * w), kernel = Array.from({ length: 2 * m + 1 }, (_, i) => Math.exp(-.5 * ((i - m) / w) ** 2)), sum = kernel.reduce((a, b) => a + b, 0);
    this.u = lat.map((l, j) => { let s = 0; for (let i = -m; i <= m; i++) s += raw[Math.min(Math.max(j - i, 0), ny - 1)]! * kernel[i + m]! / sum; return s * Math.min(1, Math.cos(l) / Math.cos(rad(86))); });
    const psid = this.psid = new Float64Array(ny); for (let j = 1; j < ny; j++) psid[j] = psid[j - 1]! + .5 * (this.u[j]! + this.u[j - 1]!); for (let j = 0; j < ny; j++) psid[j]! *= -dl * R;
    let a = 0, b = 0; for (let j = 0; j < ny; j++) { const c = Math.cos(lat[j]!); a += psid[j]! * c; b += c; } for (let j = 0; j < ny; j++) psid[j]! -= a / b;
    const g = lat.map((l, j) => j === ny - 1 ? 0 : (psid[j + 1]! - psid[j]!) * Math.cos(l + .5 * dl));
    this.q0 = lat.map((l, j) => (g[j]! - (j ? g[j - 1]! : 0)) / (Math.cos(l) * dl ** 2 * R ** 2) + this.f[j]!);
    this.q = new Float64Array(ny * nx); for (let j = 0; j < ny; j++) this.q.fill(this.q0[j]!, j * nx, (j + 1) * nx);
    this.f45 = 2 * F.spin * Math.sin(Math.PI / 4); const lats = [...lat], Ld = [...this.k2].map(k => 1 / Math.sqrt(k)), us = [...this.u]; this.uAt = x => interp(x, lats, us);
    this.rows = F.vortices.map(([lo, la, r, st, v, sh]) => { const L = interp(rad(la), lats, Ld); return [...unit(lo, la), r / R, st, -Math.sign(la) * 2.1 * v / Math.min(L, r) * (1 + .3 * Math.min(L, r) / Math.max(L, r)), sh]; });
    this.stamp(this.q, this.rows); this.held = F.vortices.flatMap((v, k) => v[2] > 1.4e6 || Math.abs(v[1]) > 80 ? [k] : []);
    this.births = births(F, -DAY * F.stormLife * 3, DAY * (F.spinup + F.keep + 1));
  }
  /** Adds patches. */
  private stamp(q: Float64Array, rows: readonly Row[]): void {
    const { ny, nx } = this;
    for (let j = 0; j < ny; j++) {
      const sl = Math.sin(this.lat[j]!), cl = Math.cos(this.lat[j]!);
      for (const [cx, cy, cz, a, st, A, sh] of rows) {
        if (Math.abs(sl - cz) > 4 * a && Math.abs(Math.asin(cz) - this.lat[j]!) > 4 * a) continue;
        const cc = Math.max(Math.sqrt(cx * cx + cy * cy), 1e-6);
        for (let i = 0; i < nx; i++) {
          const x = cl * this.cosLon[i]!, y = cl * this.sinLon[i]!, d = x * cx + y * cy + sl * cz;
          if (d < 0) continue;
          const e = (-cy * x + cx * y) / cc, n = (sl - d * cz) / cc, r2 = ((e / st) ** 2 + n * n) / (a * a);
          if (r2 < 16) q[j * nx + i]! += A * (Math.exp(-r2 * r2) - sh * r2 * Math.exp(-.55 * r2));
        }
      }
    }
  }
  /** Pulls q toward each held spot inside its rim, and clears debris of the same sign just outside. */
  private nudge(q: Float64Array, rows: readonly Row[], k: number): void {
    const { ny, nx, q0 } = this;
    for (let j = 0; j < ny; j++) {
      const sl = Math.sin(this.lat[j]!), cl = Math.cos(this.lat[j]!);
      for (const [cx, cy, cz, a, st, A, sh] of rows) {
        if (Math.abs(Math.asin(cz) - this.lat[j]!) > 1.6 * a) continue;
        const cc = Math.max(Math.sqrt(cx * cx + cy * cy), 1e-6);
        for (let i = 0; i < nx; i++) {
          const x = cl * this.cosLon[i]!, y = cl * this.sinLon[i]!, d = x * cx + y * cy + sl * cz, o = j * nx + i;
          if (d < 0) continue;
          const e = (-cy * x + cx * y) / cc, n = (sl - d * cz) / cc, r2 = ((e / st) ** 2 + n * n) / (a * a);
          if (r2 >= 2.2 && r2 < 14 && sh === 0 && (q[o]! - q0[j]!) * A > .25 * A * A) q[o]! += k * (q0[j]! - q[o]!);
          if (r2 < 2.2) q[o]! += k * Math.exp(-r2 * r2 * r2) * (q0[j]! + A * Math.exp(-r2 * r2) - q[o]!);
        }
      }
    }
  }
  /** The streamfunction of q. Two rows go through one transform. */
  psi(): Float64Array {
    const { ny, nx, dl, lat, k2, fft } = this, nm = ny + 1, R2 = (this.F.R * dl) ** 2, Re = new Float64Array(ny * nm), Im = new Float64Array(ny * nm), re = new Float64Array(nx), im = new Float64Array(nx), out = new Float64Array(ny * nx);
    for (let j = 0; j < ny; j += 2) {
      const a = this.f[j]! + this.psid[j]! * k2[j]!, b = this.f[j + 1]! + this.psid[j + 1]! * k2[j + 1]!;
      for (let i = 0; i < nx; i++) { re[i] = this.q[j * nx + i]! - a; im[i] = this.q[(j + 1) * nx + i]! - b; }
      fft(re, im, -1);
      for (let m = 0; m < nm; m++) { const c = (nx - m) % nx; Re[j * nm + m] = .5 * (re[m]! + re[c]!); Im[j * nm + m] = .5 * (im[m]! - im[c]!); Re[(j + 1) * nm + m] = .5 * (im[m]! + im[c]!); Im[(j + 1) * nm + m] = .5 * (re[c]! - re[m]!); }
    }
    // All wavenumbers at once, row by row, as they lie in memory.
    const s = Float64Array.from({ length: nm }, (_, m) => (2 * Math.sin(Math.PI * m / (2 * ny)) / (Math.PI / ny)) ** 2 * dl * dl), cp = new Float64Array(ny * nm);
    for (let j = 0; j < ny; j++) {
      const cc = Math.cos(lat[j]!), a = j ? Math.cos(lat[j]! - .5 * dl) / cc / R2 : 0, c = j < ny - 1 ? Math.cos(lat[j]! + .5 * dl) / cc / R2 : 0, o = j * nm, p = o - nm;
      for (let m = 0; m < nm; m++) {
        const b = -(a + c) - s[m]! / (cc * cc * R2) - k2[j]!, w = j ? 1 / (b - a * cp[p + m]!) : 1 / b;
        cp[o + m] = c * w;
        if (j) { Re[o + m] = (Re[o + m]! - a * Re[p + m]!) * w; Im[o + m] = (Im[o + m]! - a * Im[p + m]!) * w; } else { Re[m]! *= w; Im[m]! *= w; }
      }
    }
    for (let j = ny - 2; j >= 0; j--) { const o = j * nm, n = o + nm; for (let m = 0; m < nm; m++) { Re[o + m]! -= cp[o + m]! * Re[n + m]!; Im[o + m]! -= cp[o + m]! * Im[n + m]!; } }
    for (let j = 0; j < ny; j += 2) {
      const o = j * nm, p = o + nm;
      for (let m = 0; m < nm; m++) { const ends = m === 0 || m === ny, a = Re[o + m]!, b = ends ? 0 : Im[o + m]!, c = Re[p + m]!, d = ends ? 0 : Im[p + m]!; re[m] = a - d; im[m] = b + c; if (!ends) { re[nx - m] = a + d; im[nx - m] = c - b; } }
      fft(re, im, 1);
      for (let i = 0; i < nx; i++) { out[j * nx + i] = re[i]! / nx; out[(j + 1) * nx + i] = im[i]! / nx; }
    }
    return out;
  }
  /** Velocity in space on the grid, with its ghosts. */
  private velocity(psi: Float64Array | Float32Array): Float32Array {
    const { ny, nx, dl, lat } = this, R = this.F.R, W = nx + 4, V = new Float32Array(ny * nx * 3);
    for (let j = 0; j < ny; j++) {
      const sl = Math.sin(lat[j]!), cl = Math.cos(lat[j]!);
      for (let i = 0; i < nx; i++) {
        const o = (j + 2) * W + i + 2, u = -(8 * (psi[o + W]! - psi[o - W]!) - (psi[o + 2 * W]! - psi[o - 2 * W]!)) / (12 * dl * R), v = (8 * (psi[o + 1]! - psi[o - 1]!) - (psi[o + 2]! - psi[o - 2]!)) / (12 * dl * R * cl), s = this.sinLon[i]!, c = this.cosLon[i]!, k = 3 * (j * nx + i);
        V[k] = -u * s - v * sl * c; V[k + 1] = u * c - v * sl * s; V[k + 2] = v * cl;
      }
    }
    return pad(V, ny, nx, 3) as Float32Array;
  }
  /** q at the places the nodes' air came from, three midpoint turns in the wind of the middle of the step. */
  private advect(q: Float64Array | Float32Array, V: Float32Array, dt: number): Float64Array {
    const { ny, nx, dl, lat } = this, W = nx + 4, out = new Float64Array(ny * nx), h = .5 * dt / this.F.R, two = 2 * Math.PI;
    for (let j = 0; j < ny; j++) {
      const sl = Math.sin(lat[j]!), cl = Math.cos(lat[j]!);
      for (let i = 0; i < nx; i++) {
        const x = cl * this.cosLon[i]!, y = cl * this.sinLon[i]!, z = sl, v = 3 * ((j + 2) * W + i + 2); let vx = V[v]!, vy = V[v + 1]!, vz = V[v + 2]!, a = 0, b = 0, c = 0;
        for (let it = 0; ; it++) {
          a = x - vx * h; b = y - vy * h; c = z - vz * h; const n = 1 / Math.sqrt(a * a + b * b + c * c); a *= n; b *= n; c *= n;
          if (it === 2) break;
          let l = Math.atan2(b, a); if (l < 0) l += two; let g = l / dl + 1.5, f = (Math.asin(c) + Math.PI / 2) / dl + 1.5; const I = Math.floor(g), J = Math.floor(f); g -= I; f -= J;
          const w0 = (1 - f) * (1 - g), w1 = (1 - f) * g, w2 = f * (1 - g), w3 = f * g, p = 3 * (J * W + I), r = p + 3 * W;
          vx = w0 * V[p]! + w1 * V[p + 3]! + w2 * V[r]! + w3 * V[r + 3]!; vy = w0 * V[p + 1]! + w1 * V[p + 4]! + w2 * V[r + 1]! + w3 * V[r + 4]!; vz = w0 * V[p + 2]! + w1 * V[p + 5]! + w2 * V[r + 2]! + w3 * V[r + 5]!;
        }
        const p = x * a + y * b + z * c; a = 2 * p * a - x; b = 2 * p * b - y; c = 2 * p * c - z;     // the far end of the arc
        let l = Math.atan2(b, a); if (l < 0) l += two; const g = l / dl + 1.5, f = (Math.asin(Math.min(Math.max(c, -1), 1)) + Math.PI / 2) / dl + 1.5, I = Math.floor(g), J = Math.floor(f), s = g - I, t = f - J;
        const x0 = ((-.5 * s + 1) * s - .5) * s, x1 = (1.5 * s - 2.5) * s * s + 1, x2 = ((-1.5 * s + 2) * s + .5) * s, x3 = (.5 * s - .5) * s * s, y0 = ((-.5 * t + 1) * t - .5) * t, y1 = (1.5 * t - 2.5) * t * t + 1, y2 = ((-1.5 * t + 2) * t + .5) * t, y3 = (.5 * t - .5) * t * t, o = J * W + I;
        const row = (k: number) => x0 * q[k - 1]! + x1 * q[k]! + x2 * q[k + 1]! + x3 * q[k + 2]!, m0 = q[o]!, m1 = q[o + 1]!, m2 = q[o + W]!, m3 = q[o + W + 1]!;
        out[j * nx + i] = Math.min(Math.max(y0 * row(o - W) + y1 * row(o) + y2 * row(o + W) + y3 * row(o + 2 * W), Math.min(m0, m1, m2, m3)), Math.max(m0, m1, m2, m3));
      }
    }
    return out;
  }
  /** One step. Returns the streamfunction at its beginning. */
  step(): Float64Array {
    const { F, ny, nx } = this, dt = F.dt, p = this.psi(), V = this.velocity(pad(p, ny, nx)), M = this.V ? V.map((v, i) => 1.5 * v - .5 * this.V![i]!) : V; this.V = V;
    const q = this.advect(pad(this.q, ny, nx), M, dt);
    for (let j = 0; j < ny; j++) { let m = 0; for (let i = 0; i < nx; i++) m += q[j * nx + i]!; m /= nx; const e = 1 - dt / (F.drag * DAY), to = m + (this.q0[j]! - m) * dt / (F.pull * DAY); for (let i = 0; i < nx; i++) q[j * nx + i] = (q[j * nx + i]! - m) * e + to; }
    const life = F.stormLife * DAY, now = this.births.filter(b => b[0] <= this.t && b[0] > this.t - life);
    if (now.length) this.stamp(q, now.map(([t, lon, la, r, way, much]) => [...unit(lon + deg(this.uAt(rad(la)) * (this.t - t) / (F.R * Math.cos(rad(la)))), la), r / F.R, 1.3, -Math.sign(la) * way * much * F.stormQ * this.f45 * dt / life * Math.min(1, Math.abs(Math.sin(rad(la))) / .3), .12]));
    if (F.hold && this.held.length) this.nudge(q, this.held.map(k => { const r = this.rows[k]!; return [...unit(deg(Math.atan2(r[1], r[0])) + drift(F, k, this.t), deg(Math.asin(r[2]))), r[3], r[4], r[5], r[6]]; }), dt / (F.hold * DAY));
    this.q = q; this.t += dt; return p;
  }
}
/** Streamfunctions of the days that are kept, one after another, `ny` by twice that (half the solver's where it is fine), and what the makers of cloud need. */
export interface Run { psi: Float32Array[]; t: number[]; births: Birth[]; u: Float64Array; ny: number }
export function* run(F: Flow): Generator<number, Run> {
  const s = new Solver(F), psi: Float32Array[] = [], t: number[] = [], n0 = Math.trunc(F.spinup * DAY / F.dt), n = Math.trunc((F.spinup + F.keep) * DAY / F.dt), k = F.ny > 600 ? 2 : 1, ny = F.ny / k, nx = 2 * ny;
  for (let i = 0; i <= n; i++) {
    const now = s.t, p = s.step();
    if (i >= n0) { const o = new Float32Array(ny * nx); for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) o[y * nx + x] = k === 1 ? p[y * nx + x]! : .25 * (p[2 * y * s.nx + 2 * x]! + p[2 * y * s.nx + 2 * x + 1]! + p[(2 * y + 1) * s.nx + 2 * x]! + p[(2 * y + 1) * s.nx + 2 * x + 1]!); psi.push(o); t.push(now); }
    yield i / n;
  }
  return { psi, t, births: s.births, u: s.u, ny };
}
