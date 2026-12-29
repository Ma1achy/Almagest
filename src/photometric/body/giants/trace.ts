/**
 * Where did this air come from, and what happened to it on the way? trace.py of cloud/planet-giants, line by line. Points are carried back through the kept streamfunctions
 * and seeded eddies below their grid, and gather a fading memory of what they passed: the exact solution for a dye that is carried and slowly renewed, so nothing smears
 * at any magnification. APPROXIMATE: the eddies below the grid.
 */
import { DAY, drift, pad, table, unit, type Flow, type Run, type V3 } from './flow';
import type { Kind } from './kinds';

const hash = (i: number, j: number, k: number, s: number) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1440662683) + Math.imul(s, 1274126177) | 0; h = Math.imul(h ^ h >>> 15, 2246822519); h = Math.imul(h ^ h >>> 13, 3266489917); return (h ^ h >>> 16) >>> 0; };
const GX = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0], GY = [1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1], GZ = [0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1];
/** Gradient noise without mean, of nearly unit spread. */
export function noise(x: number, y: number, z: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); x -= i; y -= j; z -= k;
  const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10); let r = 0;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) { const g = hash(i + a, j + b, k + c, s) % 12; r += (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w) * (GX[g]! * (x - a) + GY[g]! * (y - b) + GZ[g]! * (z - c)); }
  return r * 3.75;
}
/** Its gradient, added into `G` times `m`. */
const G = new Float64Array(3);
function slope(x: number, y: number, z: number, s: number, m: number): void {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); x -= i; y -= j; z -= k;
  const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10), du = 30 * x * x * (x * (x - 2) + 1), dv = 30 * y * y * (y * (y - 2) + 1), dw = 30 * z * z * (z * (z - 2) + 1); let gx = 0, gy = 0, gz = 0;
  for (let a = 0; a < 2; a++) { const A = a ? u : 1 - u, dA = a ? du : -du; for (let b = 0; b < 2; b++) { const B = b ? v : 1 - v, dB = b ? dv : -dv; for (let c = 0; c < 2; c++) {
    const C = c ? w : 1 - w, dC = c ? dw : -dw, g = hash(i + a, j + b, k + c, s) % 12, q = GX[g]! * (x - a) + GY[g]! * (y - b) + GZ[g]! * (z - c), t = A * B * C;
    gx += t * GX[g]! + dA * B * C * q; gy += t * GY[g]! + A * dB * C * q; gz += t * GZ[g]! + A * B * dC * q;
  } } }
  G[0]! += m * gx * 3.75; G[1]! += m * gy * 3.75; G[2]! += m * gz * 3.75;
}
/** Octaves added to unit spread, whatever their number. */
export function fbm(x: number, y: number, z: number, s: number, octaves: number, gain: number): number {
  let a = 1, v = 0, r = 0; for (let o = 0; o < octaves; o++) { r += a * noise(x, y, z, s + 101 * o); v += a * a; a *= gain; x = 2.03 * x + 17.3; y = 2.03 * y - 5.1; z = 2.03 * z + 9.7; } return r / Math.sqrt(v);
}
/** The two living generations of a noise: number, age, weight. Squares of the weights add to one. */
const generations = (t: number, life: number) => [0, 1].map(h => { const g = t / life + .5 * h, n = Math.floor(g); return [2 * n + h, (g - n) * life, Math.sin(Math.PI * (g - n))] as const; });
const LIVES = [6, 2.5, .8] as const, SIZES = [4.5e6, 1.6e6, 5e5] as const, GAINS = [.62, .55, .5] as const;
/** Numbers for each point: cloud and dye it remembers; fresh storm cloud, turning, clearing by waves; its own turning. */
export const FOUND = 6;

/** The kept flow of one planet, ready to be asked at its last moment. */
export class Weather {
  readonly psi: Float32Array[]; readonly fresh: Float32Array[]; readonly turning: Float32Array[]; readonly dl: number; readonly t1: number; readonly dt: number; readonly n: number; readonly stops: number[]; readonly gens: { g: ReturnType<typeof generations>; at: number[] }[];
  private readonly bands: Float64Array; private readonly eddies: (readonly [fr: number, v: number, life: number, k: number])[];
  constructor(readonly F: Flow, readonly K: Kind, readonly run: Run, pxKm: number) {
    const nx = 2 * run.ny; this.dl = Math.PI / run.ny; this.dt = run.t[1]! - run.t[0]!; this.t1 = run.t[run.t.length - 1]!; this.n = Math.trunc(K.window * DAY / this.dt);
    if (this.t1 - this.n * this.dt < run.t[0]! - 1) throw new RangeError('The kept days are fewer than the air remembers');
    this.psi = run.psi.map(p => pad(p, run.ny, nx) as Float32Array); const made = run.psi.map((p, k) => this.sources(p, run.t[k]!)); this.fresh = made.map(m => m[0]); this.turning = made.map(m => m[1]);
    const col = [1, 2, 3].map(c => table(K.bands.map(b => [b[0], b[c]!] as const))); this.bands = new Float64Array(1441 * 3); for (let i = 0; i <= 1440; i++) for (let c = 0; c < 3; c++) this.bands[3 * i + c] = col[c]!(-90 + i / 8);
    this.eddies = K.eddies.filter(e => e[0] / 1e3 > 1.5 * pxKm).map(([a, v, l], k) => [F.R / a, v, l * DAY, k]);
    const at = (age: number) => Math.max(1, Math.min(this.n, evenly(age / this.dt)));
    const gens = (K.lives ?? LIVES).map(l => { const g = generations(this.t1, l * DAY); return { g, at: g.map(x => at(x[1])) }; }); this.stops = [...new Set(gens.flatMap(x => x.at))].sort((a, b) => a - b); this.gens = gens;
  }
  /** Fresh storm cloud, and turning over f at 45 degrees (+ against the planet's), with ghosts. */
  private sources(p: Float32Array, t: number): [Float32Array, Float32Array] {
    const { F, run, dl } = this, ny = run.ny, nx = 2 * ny, z = new Float64Array(nx), turn = new Float32Array(ny * nx), fresh = new Float32Array(ny * nx), f45 = 2 * F.spin * Math.sin(Math.PI / 4), life = F.stormLife * DAY;
    for (let j = 0; j < ny; j++) {
      const la = -Math.PI / 2 + (j + .5) * dl, c = Math.cos(la), cn = Math.cos(la + .5 * dl), cs = Math.cos(la - .5 * dl), at = (y: number, i: number) => y < 0 ? p[(i + ny) % nx]! : y >= ny ? p[(ny - 1) * nx + (i + ny) % nx]! : p[y * nx + i]!; let mean = 0;
      for (let i = 0; i < nx; i++) { const o = p[j * nx + i]!; z[i] = ((p[j * nx + (i + 1) % nx]! + p[j * nx + (i + nx - 1) % nx]! - 2 * o) / Math.max(c, .03) ** 2 + (cn * (at(j + 1, i) - o) - cs * (o - at(j - 1, i))) / c) / (dl * F.R) ** 2; mean += z[i]! / nx; }
      for (let i = 0; i < nx; i++) turn[j * nx + i] = Math.min(Math.max(-(z[i]! - mean) * Math.sign(la) / f45, -1.5), 1.5);
    }
    // The jets of the solver, read between the poles as they were stored.
    const u = run.u, wind = (lat: number) => { const x = (lat + Math.PI / 2) / Math.PI * (u.length - 1), i = Math.min(Math.floor(x), u.length - 2); return u[i]! + (u[i + 1]! - u[i]!) * (x - i); };
    for (const [t0, lon, lat, r, , much] of run.births) {
      if (!(t0 <= t && t0 > t - life)) continue;
      const [cx, cy, cz] = unit(lon + wind(lat * Math.PI / 180) * (t - t0) / (F.R * Math.cos(lat * Math.PI / 180)) * 180 / Math.PI, lat), a = .5 * r / F.R, A = Math.sin(Math.PI * (t - t0) / life) * much, m = Math.asin(cz) + Math.PI / 2;
      for (let j = Math.max(Math.trunc((m - 3 * a) / dl), 0); j < Math.min(Math.trunc((m + 3 * a) / dl) + 1, ny); j++) { const la = -Math.PI / 2 + (j + .5) * dl, c = Math.cos(la), s = Math.sin(la); for (let i = 0; i < nx; i++) { const lo = (i + .5) * dl, d = 2 - 2 * (c * Math.cos(lo) * cx + c * Math.sin(lo) * cy + s * cz); if (d < 9 * a * a) fresh[j * nx + i]! += A * Math.exp(-d / (a * a)); } }
    }
    return [pad(fresh, ny, nx) as Float32Array, pad(turn, ny, nx) as Float32Array];
  }
  private readonly o = { vx: 0, vy: 0, vz: 0, lat: 0, lon: 0 };
  private wind(x: number, y: number, z: number, psi: Float32Array, t: number, amp: number, fade: Float64Array): void {
    const { dl, F, K } = this, R = F.R, W = 2 * this.run.ny + 4; let lon = Math.atan2(y, x); if (lon < 0) lon += 2 * Math.PI;
    const lat = Math.asin(Math.min(Math.max(z, -1), 1)), cl = Math.max(Math.sqrt(x * x + y * y), 2e-3), g = lon / dl + 1.5, f = (lat + Math.PI / 2) / dl + 1.5, I = Math.floor(g), J = Math.floor(f), s = g - I, q = f - J;
    const a0 = ((-.5 * s + 1) * s - .5) * s, a1 = (1.5 * s - 2.5) * s * s + 1, a2 = ((-1.5 * s + 2) * s + .5) * s, a3 = (.5 * s - .5) * s * s, b0 = ((-.5 * q + 1) * q - .5) * q, b1 = (1.5 * q - 2.5) * q * q + 1, b2 = ((-1.5 * q + 2) * q + .5) * q, b3 = (.5 * q - .5) * q * q;
    const da0 = (-1.5 * s + 2) * s - .5, da1 = (4.5 * s - 5) * s, da2 = (-4.5 * s + 4) * s + .5, da3 = (1.5 * s - 1) * s, db0 = (-1.5 * q + 2) * q - .5, db1 = (4.5 * q - 5) * q, db2 = (-4.5 * q + 4) * q + .5, db3 = (1.5 * q - 1) * q;
    let px = 0, py = 0;
    for (let m = 0; m < 4; m++) { const o = (J - 1 + m) * W + I - 1, v0 = psi[o]!, v1 = psi[o + 1]!, v2 = psi[o + 2]!, v3 = psi[o + 3]!, b = m === 0 ? b0 : m === 1 ? b1 : m === 2 ? b2 : b3, d = m === 0 ? db0 : m === 1 ? db1 : m === 2 ? db2 : db3; px += b * (da0 * v0 + da1 * v1 + da2 * v2 + da3 * v3); py += d * (a0 * v0 + a1 * v1 + a2 * v2 + a3 * v3); }
    px /= dl; py /= dl;
    for (const [L, wide, A, n, c] of K.waves) { const e = (lat - L) / wide; if (Math.abs(e) < 4) { const w = A * Math.exp(-.5 * e * e), ph = n * (lon - c * t); px += -n * w * Math.sin(ph); py += -e / wide * w * Math.cos(ph); } }
    const u = -py / R, v = px / (R * cl), ex = -y / cl, ey = x / cl; let vx = u * ex - v * z * x / cl, vy = u * ey - v * z * y / cl, vz = v * cl;
    for (const [fr, V, life, k] of this.eddies) {
      G.fill(0); for (let h = 0; h < 2; h++) { const g0 = t / life + .5 * h, n = Math.floor(g0); slope(x * fr, y * fr, z * fr, F.seed + 7919 * (2 * n + h) + 31 * k, fade[k]! * Math.sin(Math.PI * (g0 - n))); }
      const w = V * amp * .55; vx += w * (y * G[2]! - z * G[1]!); vy += w * (z * G[0]! - x * G[2]!); vz += w * (x * G[1]! - y * G[0]!);
    }
    const o = this.o; o.vx = vx; o.vy = vy; o.vz = vz; o.lat = lat; o.lon = lon;
  }
  /** Points (unit, three numbers each) carried back: what they found, and where they were at each of `stops`. */
  trace(P: ArrayLike<number>): { found: Float32Array; from: Float32Array } {
    const N = P.length / 3, found = new Float32Array(N * FOUND), S = this.stops.length, from = new Float32Array(N * S * 3), { F, K, n, dt: h, t1, bands: T, o } = this, fade = new Float64Array(K.eddies.length), mem = K.memory.map(m => m * DAY) as [number, number], dlt = Math.PI / 1440, W = 2 * this.run.ny + 4, t0 = this.run.t[0]!;
    const at = (A: Float32Array, g: number, f: number) => { const I = Math.floor(g), J = Math.floor(f); g -= I; f -= J; const p = J * W + I; return (1 - f) * ((1 - g) * A[p]! + g * A[p + 1]!) + f * ((1 - g) * A[p + W]! + g * A[p + W + 1]!); };
    for (let q = 0; q < N; q++) {
      let x = P[3 * q]!, y = P[3 * q + 1]!, z = P[3 * q + 2]!, sum = 0, a = 0, c0 = 0, c1 = 0, c2 = 0, c3 = 0, c4 = 0;
      for (let i = 0; i < n; i++) {
        // Small eddies fold recent history alone.
        for (const [, , life, k] of this.eddies) fade[k] = Math.exp(-(((i + .5) * h / (1.2 * life)) ** 2));
        const tm = t1 - (i + .5) * h, k = Math.min(Math.max(Math.floor((tm - t0) / h + .5), 0), this.psi.length - 1);
        let f = (Math.asin(Math.min(Math.max(z, -1), 1)) + Math.PI / 2) / dlt, J = Math.min(Math.trunc(f), 1439); f -= J; const amp = T[3 * J + 2]! * (1 - f) + T[3 * J + 5]! * f;
        this.wind(x, y, z, this.psi[k]!, tm, amp, fade); const e = .5 * h / F.R, x1 = x - o.vx * e, y1 = y - o.vy * e, z1 = z - o.vz * e; let m = 1 / Math.sqrt(x1 * x1 + y1 * y1 + z1 * z1);
        this.wind(x1 * m, y1 * m, z1 * m, this.psi[k]!, tm, amp, fade);
        f = (o.lat + Math.PI / 2) / dlt; J = Math.min(Math.trunc(f), 1439); f -= J; const w = Math.exp(-(i + .5) * h / mem[0]), w2 = Math.exp(-(i + .5) * h / mem[1]); let clear = 0;
        for (let v = 0; v < K.waves.length; v++) if (K.clears[v]) { const [L, wide, , num, c] = K.waves[v]!, g = (o.lat - L - .1 * wide) / (.62 * wide), lc = o.lon - c * tm; clear += K.clears[v]! * Math.exp(-.5 * g * g) * Math.max(0, Math.cos(num * lc)) ** 3 * Math.max(0, .62 + .38 * Math.sin(3 * lc + 1) + .3 * Math.sin(4 * lc + 4)); }
        const g = o.lon / this.dl + 1.5, ff = (o.lat + Math.PI / 2) / this.dl + 1.5, turn = at(this.turning[k]!, g, ff);
        c0 += w * (T[3 * J]! * (1 - f) + T[3 * J + 3]! * f); c1 += w * (T[3 * J + 1]! * (1 - f) + T[3 * J + 4]! * f); c2 += w2 * at(this.fresh[k]!, g, ff); c3 += w2 * turn; c4 += w2 * clear; sum += w;
        if (i === 0) found[q * FOUND + 5] = turn;
        const d = h / F.R; x -= o.vx * d; y -= o.vy * d; z -= o.vz * d; m = 1 / Math.sqrt(x * x + y * y + z * z); x *= m; y *= m; z *= m;
        while (a < S && this.stops[a] === i + 1) { const p = (q * S + a) * 3; from[p] = x; from[p + 1] = y; from[p + 2] = z; a++; }
      }
      const s2 = mem[1] / h * (1 - Math.exp(-n * h / mem[1])), p = q * FOUND; found[p] = c0 / sum; found[p + 1] = c1 / sum; found[p + 2] = c2 / s2; found[p + 3] = c3 / s2; found[p + 4] = c4 / s2;
    }
    return { found, from };
  }
  /** The three noises of a point, from where it was at each stop (three numbers a stop, unit). */
  noises(from: ArrayLike<number>, at: number, pxKm: number, out: Float64Array): void {
    for (let k = 0; k < 3; k++) {
      const size = SIZES[k]! * (this.K.scale ?? 1), fr = this.F.R / size, octaves = Math.trunc(Math.min(Math.max(Math.log2(size / 1e3 / pxKm), 1), 7)); let v = 0;
      this.gens[k]!.g.forEach(([num, , w], h) => { const p = at + 3 * this.stops.indexOf(this.gens[k]!.at[h]!); v += w * Math.fround(fbm(from[p]! * fr, from[p + 1]! * fr, from[p + 2]! * fr * 1.5, this.F.seed + 5003 * num + 97 * k, octaves, GAINS[k]!)); });
      out[k] = v;
    }
  }
  /** Listed spots about a point at the last moment: radius in each spot's own (99: far), and the angle round it. */
  spots(): (P: V3, r: Float64Array, angle: Float64Array) => void {
    const rows = this.F.vortices.map(([lo, la, a, st], k) => { const c = unit(lo + drift(this.F, k, this.t1), la); return { c, cc: Math.max(Math.hypot(c[0], c[1]), 1e-6), a, st, round: Math.abs(la) > 80 || a > 4e6 }; });
    return (P, r, angle) => rows.forEach(({ c, cc, a, st, round }, k) => { const m = P[0] * c[0] + P[1] * c[1] + P[2] * c[2], e = (-c[1] * P[0] + c[0] * P[1]) / cc, n = (P[2] - m * c[2]) / cc; angle[k] = round ? Math.atan2(n, e) : 0; r[k] = m > .2 ? Math.sqrt((e / st) ** 2 + n * n) * this.F.R / a : 99; });
  }
}
/** Rounded as numpy does: halves to the even side. */
function evenly(x: number): number { const f = Math.floor(x), d = x - f; return d > .5 || d === .5 && f % 2 ? f + 1 : f; }
