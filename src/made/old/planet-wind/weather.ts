// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/planet-wind/weather.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
// Weather larger than about 100 km: wind belts, moving lows and highs with cold fronts, hurricanes, and the tide-locked case.
// Wind here is the ten-minute mean at 10 m over open sea. Either seeded and closed form (`SeededWeather`), or read from
// stored climate maps (`MapWeather`). Both answer the same question, so nobody downstream needs to know which it is.
import { type V3, Rand, clamp, cross, dot, hash4, mix, ng, noise, sat, scale, smooth, unit } from '../planet-surfaces/core.ts';
import { type WindBody, engineSpeed } from './body.ts';

export interface WeatherState { /** 10 m mean wind, m/s, tangent to the sphere, body frame. */ v: V3; /** Surface minus air temperature, K. */ dT: number; /** Depth of the stirred layer, m. */ depth: number; /** 0..1 chance of showers with cold pools. */ wet: number; /** Surface pressure less the mean, over air density: m2/s2. */ press: number }
export const weatherState = (): WeatherState => ({ v: [0, 0, 0], dT: 1, depth: 900, wet: 0, press: 0 });
export interface Weather { at(d: V3, t: number, o: WeatherState): WeatherState }

/** One turning system. kind 0 low with cold front, 1 high, 2 hurricane. */
export interface Vortex { c: V3; rm: number; vm: number; kind: number; turn: number; front: number }

export class SeededWeather implements Weather {
  b: WindBody; seed: number; /** Speed over Earth's. */ k: number; /** Edge of the dry belt, degrees. */ belt: number; rm: number; n: number;
  /** Systems set by hand (pictures, stories); they follow the same laws. */ extra: Vortex[] = []; /** Switch the seeded systems off. */ calm = false;
  private memoT = NaN; private memo: Vortex[] = [];
  constructor(b: WindBody, seed: number) {
    this.b = b; this.seed = seed; this.k = 1.12 * (b.mean ?? engineSpeed(b)) / 6.6;   /* 1.12: brings the global mean over sea to `mean` */ const s = Math.max(Math.abs(b.spin) / 7.292e-5, 1e-3);
    this.belt = clamp(30 * s ** -0.5, 8, 80); this.rm = Math.min(5.5e5 / s * Math.sqrt(b.gas * b.T / (287 * 288)), 0.32 * b.R); this.n = Math.round(clamp(0.24 * (b.R / this.rm) ** 2, 2, 70));
  }
  /** Systems alive at time t. Each slot hands over to a new one when its life ends; strength is zero at both ends. */
  systems(t: number): Vortex[] {
    if (t === this.memoT) return this.memo; const out: Vortex[] = [], b = this.b, sg = Math.sign(b.spin) || 1; this.memoT = t;
    if (!this.calm) {
      for (let j = 0; j < this.n; j++) {
        const life = 6 * 86400 * clamp(1 / this.k, 0.5, 6), ph = hash4(j, 1, 2, this.seed) / 4294967296, id = Math.floor(t / life + ph), a = t / life + ph - id, r = new Rand(hash4(j, id, 77, this.seed)), high = r.u() < 0.42, ns = r.u() < 0.5 ? 1 : -1;
        const lat0 = high ? this.belt * (0.75 + 0.55 * r.u()) : this.belt * (1.15 + 0.8 * r.u()), lat = Math.min(lat0 + (high ? 0 : 9 * a), 84), lon = 360 * r.u() + a * life * (high ? 4 : 9) * this.k / (b.R * Math.cos(lat * Math.PI / 180) + 1) * 180 / Math.PI;
        const env = Math.sin(Math.PI * a) ** 0.8, rm = this.rm * (high ? 1.5 : 0.75) * (0.7 + 0.7 * r.u()), vm = this.k * (high ? 5 + 3 * r.u() : 7 + 11 * r.u() ** 2) * env;
        out.push({ c: ll(lon, ns * lat), rm, vm, kind: high ? 1 : 0, turn: (high ? -1 : 1) * ns * sg, front: high ? 0 : 0.6 + 0.4 * r.u() });
      }
      for (let j = 0, m = Math.ceil(b.storms * 2); j < m; j++) {
        const life = 9 * 86400, ph = hash4(j, 5, 6, this.seed) / 4294967296, id = Math.floor(t / life + ph), a = t / life + ph - id, r = new Rand(hash4(j, id, 78, this.seed)); if (r.u() * m > b.storms || b.locked) continue;
        const ns = r.u() < 0.65 ? 1 : -1, lat = this.belt * (0.4 + 0.25 * r.u() + 0.35 * a * a), lon = 360 * r.u() - a * life * 5.5 / (b.R * Math.cos(lat * Math.PI / 180)) * 180 / Math.PI;
        out.push({ c: ll(lon, ns * lat), rm: 2.2e4 + 3e4 * r.u() + 2e4 * a, vm: (22 + 38 * r.u()) * Math.sqrt(this.k) * Math.sin(Math.PI * a) ** 0.6, kind: 2, turn: ns * sg, front: 0 });
      }
    }
    this.memo = out.concat(this.extra); return this.memo;
  }
  /** The unnamed rest of the weather: curl of a moving stream function at three sizes, strongest in the storm belts. `a`: its unit value at the largest size, which also bends the belts. */
  private wv = { v: [0, 0, 0] as V3, a: 0 };
  private waves(d: V3, t: number): { v: V3; a: number } {
    const b = this.b, w = this.wv, k = this.k; w.v = [0, 0, 0]; w.a = 0; if (this.calm) return w;
    const amp = (z: number) => { const l = Math.abs(Math.asin(z)) * 180 / Math.PI / this.belt; return 0.35 + 0.65 * smooth(0.6, 1.5, l) * smooth(3, 2.2, l); }, A = amp(d[2]), dA = (amp(Math.min(d[2] + 1e-3, 1)) - amp(Math.max(d[2] - 1e-3, -1))) / 2e-3;
    for (let q = 0; q < 4; q++) {
      const L = this.rm * [5.2, 2.6, 1.3, 0.6][q]!, sig = k * [2.2, 2.4, 1.7, 1.0][q]!, life = 4 * 86400 / [0.7, 1, 1.6, 3][q]! / Math.max(k, 0.2), H = life / 2, k0 = Math.floor(t / H), f = b.R / L, sc = sig * L / 2.6;
      for (let e = 0; e < 2; e++) { const id = k0 - e, a = t - id * H, we = Math.sin(Math.PI * a / life); if (we < 1e-3) continue;
        const turn = -(7 * k * a) / b.R, c = Math.cos(turn), s = Math.sin(turn), X = d[0] * c - d[1] * s, Y = d[0] * s + d[1] * c, n = noise(X * f + 17.3 * q, Y * f, d[2] * f * 1.15 + 0.6 * a / life, this.seed * 13 + q + 97 * id), gx = ng[0] * f, gy = ng[1] * f, G: V3 = [A * (gx * c + gy * s), A * (-gx * s + gy * c), A * ng[2] * f * 1.15 + dA * n], v = cross(d, G); for (let i = 0; i < 3; i++) w.v[i]! += we * sc / b.R * v[i]!; if (!q) w.a += we * n; }
    } return w;
  }
  at(d: V3, t: number, o: WeatherState): WeatherState {
    const b = this.b, k = this.k, lat = Math.asin(clamp(d[2], -1, 1)) * 180 / Math.PI, wob = this.waves(d, t), x = (lat + 0.13 * this.belt * wob.a) / this.belt, ax = Math.abs(x), ns = Math.sign(x), r = Math.hypot(d[0], d[1]) + 1e-9, E: V3 = [-d[1] / r, d[0] / r, 0], N = cross(d, E), sg = Math.sign(b.spin) || 1;
    let e = 0, n = 0; o.dT = b.dT; o.depth = b.depth; o.press = 0;
    if (b.locked) {   // air flows in to the hot middle of the day side; a belt runs east along the equator (published models; theoretical)
      const c = d[0], s = Math.sqrt(Math.max(1 - c * c, 0)), inn = 8 * k * s * Math.exp(-(((s - 0.55) / 0.5) ** 2)) * smooth(-0.5, 0.3, c), dir: V3 = s > 1e-6 ? [(1 - c * c) / s, -c * d[1] / s, -c * d[2] / s] : [0, 0, 0]; const w = 7 * k * Math.exp(-((lat / 22) ** 2)) * smooth(-0.2, 0.4, s);
      e = dot(dir, E) * inn + w; n = dot(dir, N) * inn; o.wet = smooth(0.6, 0.95, c) * 0.9; o.dT = b.dT * (c > 0 ? 1.5 : -0.5);
    } else {
      const trade = Math.exp(-(((ax - 0.5) / 0.36) ** 2)), west = Math.exp(-(((ax - 1.65) / 0.5) ** 2)), pole = Math.exp(-(((ax - 2.65) / 0.35) ** 2));
      e = sg * k * (-6.2 * trade + 5.6 * west - 2.5 * pole); n = k * ns * (-3.6 * trade * smooth(0, 0.18, ax) + 1.1 * west); o.wet = clamp(0.55 * Math.exp(-(((ax - 0.12) / 0.2) ** 2)) + 0.12 * west, 0, 1);
    }
    const v: V3 = [E[0] * e + N[0] * n + wob.v[0], E[1] * e + N[1] * n + wob.v[1], E[2] * e + N[2] * n + wob.v[2]];
    for (const q of this.systems(t)) {
      const cd = clamp(dot(q.c, d), -1, 1), rr = b.R * Math.acos(cd), u = rr / q.rm; if (u > (q.kind === 2 ? 16 : 4.5)) continue;
      const tn = cross(q.c, d), l = Math.hypot(tn[0], tn[1], tn[2]) + 1e-9, T: V3 = scale(tn, q.turn / l), I = cross(d, scale(tn, 1 / l));   // I points outward
      let V: number, inflow: number;
      if (q.kind === 2) { const B = 1.6, y = (1 / Math.max(u, 0.02)) ** B; V = q.vm * Math.sqrt(y * Math.exp(1 - y)) * smooth(16, 6, u); inflow = 0.36 * smooth(0.4, 1.4, u); o.wet = Math.max(o.wet, 0.8 * smooth(14, 3, u)); o.press -= q.vm * q.vm / B * Math.E * (1 - Math.exp(-y)); }
      else { V = q.vm * u * Math.exp(0.5 * (1 - u * u)); inflow = 0.28 * (q.kind ? -1 : 1); o.press += (q.kind ? 1 : -1) * q.vm * 1.03e-4 * q.rm * 1.65 * Math.exp(-0.5 * u * u); }
      for (let a = 0; a < 3; a++) v[a]! += V * (T[a]! * Math.cos(inflow) - I[a]! * Math.sin(inflow));
      if (q.front && u > 0.08 && u < 3.2) {
        // cold front: an arc trailing from the low toward the equator. Behind it (west) the wind turns poleward-to-equatorward at once.
        const ec = unit([-q.c[1], q.c[0], 0]), nc = cross(q.c, ec), hs = Math.sign(q.c[2]) || 1, X = b.R * dot(d, ec) / q.rm, Y = hs * b.R * dot(d, nc) / q.rm;   // Y poleward
        if (Y < 0.25) { const xf = 0.9 * Math.sin(Math.min(-Y, 2.6) * 0.62 + 0.15) * Math.exp(-0.05 * Y * Y) - 0.12 * Y * Y * 0.5, s = (xf - X) * q.rm, w = 4000 + 0.004 * q.rm, on = smooth(0.25, -0.2, Y) * smooth(3, 2, u), J = 0.5 * q.vm * q.front * on * smooth(-w, w, s) * Math.exp(-Math.max(s, 0) / (0.7 * q.rm)); for (let a = 0; a < 3; a++) v[a]! += J * (0.45 * ec[a]! - 0.9 * hs * nc[a]!); o.dT += 4 * on * smooth(-w, w, s) * Math.exp(-Math.max(s, 0) / q.rm) * sat(q.vm / 8); o.wet = Math.max(o.wet, 0.5 * on * Math.exp(-((s / 3e4) ** 2))); }
      }
    }
    const g = dot(v, d); o.v = [v[0] - g * d[0], v[1] - g * d[1], v[2] - g * d[2]]; o.depth *= clamp(0.75 + 0.12 * o.dT + 0.02 * Math.hypot(v[0], v[1], v[2]), 0.4, 2.5); return o;
  }
}
/** Weather from stored maps: [time][row from south][column from lon 0], step `dt` seconds, repeated or held at the ends. */
export interface WindMaps { nx: number; ny: number; nt: number; dt: number; /** East and north wind at 10 m, m/s. */ u: Float32Array; v: Float32Array; /** Surface minus air temperature, K. */ dT?: Float32Array; depth?: Float32Array; wet?: Float32Array }
export class MapWeather implements Weather {
  m: WindMaps; b: WindBody; loop: boolean; constructor(b: WindBody, m: WindMaps, loop = false) { this.b = b; this.m = m; this.loop = loop; }
  at(d: V3, t: number, o: WeatherState): WeatherState {
    const m = this.m, lon = (Math.atan2(d[1], d[0]) / (2 * Math.PI) + 1) % 1, y = clamp((Math.asin(clamp(d[2], -1, 1)) / Math.PI + 0.5) * m.ny - 0.5, 0, m.ny - 1.001), x = lon * m.nx - 0.5 + m.nx, j = y | 0, i = Math.floor(x), fx = x - i, fy = y - j; let q = t / m.dt; q = this.loop ? ((q % m.nt) + m.nt) % m.nt : clamp(q, 0, m.nt - 1); const a = Math.min(q | 0, m.nt - 1), c = this.loop ? (a + 1) % m.nt : Math.min(a + 1, m.nt - 1), ft = q - a;
    const r = Math.hypot(d[0], d[1]) + 1e-9, N2 = m.nx * m.ny, rd = (A: Float32Array | undefined, z: number) => { if (!A) return z; const g = (k: number) => { const o0 = k * N2 + j * m.nx, o1 = o0 + m.nx, i0 = i % m.nx, i1 = (i + 1) % m.nx; return mix(mix(A[o0 + i0]!, A[o0 + i1]!, fx), mix(A[o1 + i0]!, A[o1 + i1]!, fx), fy); }; return mix(g(a), g(c), ft); };
    const e = rd(m.u, 0), n = rd(m.v, 0), E: V3 = [-d[1] / r, d[0] / r, 0], N = cross(d, E); o.v = [E[0] * e + N[0] * n, E[1] * e + N[1] * n, N[2] * n]; o.dT = rd(m.dT, this.b.dT); o.depth = rd(m.depth, this.b.depth); o.wet = rd(m.wet, 0.05); o.press = 0; return o;
  }
}
const ll = (lon: number, lat: number): V3 => { const o = lon * Math.PI / 180, a = lat * Math.PI / 180; return [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)]; };
