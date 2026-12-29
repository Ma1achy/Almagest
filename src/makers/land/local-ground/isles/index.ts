// source: cloud/alien-lands acf744467 makers/life/alien/island-ecology/islands.ts
import { imaginedLand } from './field';
import { hash4 } from '../../terrain/noise';
import { type Vector3, Rand, TAU, clamp, cross, dot, mix, noise, sat, scale, smooth, sub, unit } from '../../../life/flora/kit';
import type { Site, Spot } from '../../../life/flora/sites/site';
import type { Solid } from './net';

export interface World {
  seed: number;
  g: number;
  field: number;
  air: number;
  T: number;
  wet: number;
  imaginedLand?: boolean;
}

const active = (field: number) => field > imaginedLand.step;
export const lifts = (w: World): boolean => !!w.imaginedLand && active(w.field);
export const HOLM: World = { seed: 404, g: 6.4, field: imaginedLand.most, air: 1.7, T: 21, wet: 0.88, imaginedLand: true };
export const LAW = { L: 950, rho: 2650, strength: 4.2e6, pull: 0.135 };

export interface Isle {
  c: Vector3;
  R: number;
  T: number;
  ore: number;
  seed: number;
  up: Vector3;
  yaw: number;
  peak: number;
}

export const height = (w: Pick<World, 'field' | 'g'>, ore: number): number =>
  LAW.L * Math.log(Math.max(1e-6, LAW.pull * w.field * ore * 9.81 / w.g));

export const thickest = (w: World): number =>
  Math.sqrt(2 * LAW.L * LAW.strength / (LAW.rho * w.g));

export const spring = (w: World): number => Math.sqrt(w.g / LAW.L);

export const drift = (w: World, i: Isle, U: number): number =>
  0.5 * 1.2 * w.air * 1.1 * U * U * (Math.PI * 0.5 * i.R * i.T * 0.5)
    / (LAW.rho * Math.PI * i.R * i.R * i.T * 0.36) / (w.g / LAW.L);

const richness = (belt: number, local: number) => belt * (0.55 + 0.75 * local);
const oreAt = (rich: number, deposit: number) => (0.62 + 0.9 * rich) * (0.75 + 0.55 * deposit);
export const canLift = (field: number, g: number) => active(field) &&
  height({ field, g }, oreAt(richness(1, 1), 1)) > 0;

export function belt(w: World, x: number, y: number): number {
  const s = w.seed;
  const a = (hash4(1, 2, 3, s) / 4294967296) * Math.PI;
  const u = x * Math.cos(a) + y * Math.sin(a);
  const v = -x * Math.sin(a) + y * Math.cos(a) + 420 * noise(u / 2600, 0.3, 0.7, s);
  const r = 1 - Math.abs(noise(v / 1500, u / 9000, 0.2, s + 1)) * 2.1;
  return richness(sat(r), sat(0.5 + noise(u / 900, v / 700, 1.4, s + 2)));
}

// source: ESTIMATE, fragment size law N(>R) ~ R^-1.6
export function isles(
  w: World, x0: number, y0: number, x1: number, y1: number,
  least = 8, land: (x: number, y: number) => number = () => 0,
): Isle[] {
  if (!lifts(w)) return [];
  const top = thickest(w) / 1.05;
  const out: Isle[] = [];
  const s = w.seed;
  for (let R0 = top; R0 > least; R0 /= 2) {
    const d = R0 * 3.1;
    for (let j = Math.floor(y0 / d) - 1; j <= y1 / d + 1; j++) {
      for (let i = Math.floor(x0 / d) - 1; i <= x1 / d + 1; i++) {
        const H = (k: number) => hash4(i, j, k + Math.round(R0 * 8), s) / 4294967296;
        const x = (i + H(1)) * d;
        const y = (j + H(2)) * d;
        if (x < x0 || y < y0 || x > x1 || y > y1) continue;
        const rich = belt(w, x, y);
        if (H(3) > (R0 === top ? 0.8 : 0.34 * (R0 / top) ** 0.62) * smooth(0.3, 0.85, rich)) continue;
        let kin: Isle | null = null;
        let kd = 1e9;
        if (R0 < top / 3) {
          for (const o of out) {
            if (o.R > 2.6 * R0) {
              const k = Math.hypot(o.c[0] - x, o.c[1] - y) / o.R;
              if (k < kd) {
                kd = k;
                kin = o;
              }
            }
          }
          if (H(11) > 0.05 + 0.95 * Math.exp(-Math.max(0, kd - 1.05) / 0.85)) continue;
        }
        const R = R0 * (0.5 + 0.5 * H(4));
        const T = Math.min(thickest(w), R * mix(0.8, 1.7, H(5) ** 1.4) * (1 + 0.25 * smooth(60, 15, R)));
        const ore = oreAt(rich, H(6));
        const z = kin && kd < 4
          ? kin.c[2] - kin.T * mix(-0.12, 0.85, H(12))
          : height(w, ore) + 0.25 * T + Math.max(
              land(x, y), land(x + 0.6 * R, y), land(x - 0.6 * R, y), land(x, y + 0.6 * R), land(x, y - 0.6 * R),
            );
        if (z - 0.95 * T < 30 + land(x, y)) continue;
        const p: Vector3 = [x, y, z];
        let ok = true;
        for (const o of out) {
          const q = sub(o.c, p);
          const h = Math.hypot(q[0], q[1]);
          if (h < 0.92 * (o.R + R) && Math.abs(q[2]) < 0.75 * (o.T + T) || Math.hypot(h, q[2]) < 0.8 * (o.R + R)) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        const b = H(7) * TAU;
        const load = 0.9 * R / LAW.L * (0.4 + H(8));
        const strike = (hash4(1, 2, 3, s) / 4294967296) * Math.PI;
        const k = 0.06;
        out.push({
          c: p,
          R,
          T,
          ore,
          seed: hash4(i, j, 77 + Math.round(R0), s) % 9973,
          up: unit([load * Math.cos(b) + k * Math.cos(strike), load * Math.sin(b) + k * Math.sin(strike), 1]),
          yaw: H(9) * TAU,
          peak: H(10) > 0.5 ? 0.35 + 0.5 * (H(10) - 0.5) : 0,
        });
      }
    }
  }
  return out.sort((a, b) => b.R - a.R);
}

export function frameOf(i: Isle): { m: number[]; to: (p: Vector3) => Vector3; from: (p: Vector3) => Vector3 } {
  const z = i.up;
  const x0: Vector3 = [Math.cos(i.yaw), Math.sin(i.yaw), 0];
  const x = unit(sub(x0, scale(z, dot(x0, z))));
  const y = cross(z, x);
  return {
    m: [x[0], y[0], z[0], i.c[0], x[1], y[1], z[1], i.c[1], x[2], y[2], z[2], i.c[2]],
    to: p => [
      x[0] * p[0] + y[0] * p[1] + z[0] * p[2] + i.c[0],
      x[1] * p[0] + y[1] * p[1] + z[1] * p[2] + i.c[1],
      x[2] * p[0] + y[2] * p[1] + z[2] * p[2] + i.c[2],
    ],
    from: q => {
      const p = sub(q, i.c);
      return [dot(p, x), dot(p, y), dot(p, z)];
    },
  };
}

export const bedOf = (i: Isle): number => clamp(i.R * 0.055, 1.6, 9);

export function jointed(s: number, ja: number): (x: number, y: number, z: number, d: number, tall: number, k: number) => number {
  const jc = Math.cos(ja);
  const js = Math.sin(ja);
  return (x, y, z, d, tall, k) => {
    const w = 0.30 * noise(x / (3.1 * d), y / (3.1 * d), z / (4 * d), s + k);
    const u = (x * jc + y * js) / d + w;
    const v = (y * jc - x * js) / (d * 1.35) + 0.30 * noise(x / (3.1 * d) + 9, y / (3.1 * d), z / (4 * d), s + k);
    const q = Math.floor(z / (d * tall) + 0.15 * w + 0.45 * noise(x / (5 * d), y / (5 * d), 0.5, s + k + 1));
    const o = hash4(q, 1, k, s) / 4294967296;
    const iu = Math.floor(u + o);
    const iv = Math.floor(v + 0.5 * (iu & 1) + 0.7 * o);
    return hash4(iu, iv, q, s + k) / 4294967296 - 0.5;
  };
}

export interface Body {
  f: Solid;
  top: (x: number, y: number) => number;
  rim: (a: number) => number;
  lo: Vector3;
  hi: Vector3;
  rough: number;
}

export function body(i: Isle, detail = 1): Body {
  const { R, T, seed: s } = i;
  const L = bedOf(i);
  const rnd = new Rand(s * 31 + 7);
  const spur = Array.from({ length: 5 + Math.floor(rnd.u() * 5) }, (_, k) => {
    const a = k * 2.4 + rnd.u() * 1.4;
    const r = R * 0.72 * Math.sqrt(rnd.u()) * (k ? 1 : 0.25);
    return {
      x: r * Math.cos(a),
      y: r * Math.sin(a),
      w: R * mix(0.20, 0.46, rnd.u()),
      d: T * (k ? mix(0.35, 0.8, rnd.u()) : 0.86),
      lx: 0.18 * (rnd.u() - 0.5),
      ly: 0.18 * (rnd.u() - 0.5),
    };
  });
  const pk = Array.from({ length: i.peak ? 3 : 0 }, (_, k) => {
    const a = rnd.u() * TAU;
    const r = R * (k ? 0.4 : 0.22) * rnd.u() ** 0.5;
    return {
      x: r * Math.cos(a),
      y: r * Math.sin(a),
      w: R * mix(0.28, 0.44, rnd.u()),
      h: T * i.peak * (k ? 0.35 : 0.62) * mix(0.7, 1.1, rnd.u()),
    };
  });
  const rim = (a: number) => {
    const c = Math.cos(a);
    const q = Math.sin(a);
    return R * (
      1
      + 0.24 * noise(c * 1.2 + 9, q * 1.2, s * 0.37, 3)
      + 0.13 * noise(c * 2.9, q * 2.9 + 4, s * 0.37, 4)
      + 0.055 * noise(c * 7.5, q * 7.5, s * 0.37, 5)
    );
  };
  const top = (x: number, y: number) => {
    const r = Math.hypot(x, y);
    const e = r / rim(Math.atan2(y, x));
    let h = R * (
      0.075 * noise(x / (0.7 * R), y / (0.7 * R), s * 0.7, 11)
      + 0.035 * noise(x / (0.25 * R), y / (0.25 * R), s * 0.7, 12)
    ) + 0.9 * noise(x / 9, y / 9, 3, s & 255);
    for (const p of pk) {
      const q = Math.hypot(x - p.x, y - p.y) / p.w;
      const rg = 1 - Math.abs(noise((x - p.x) / (0.5 * p.w), (y - p.y) / (0.5 * p.w), 2.2, s & 255));
      h += p.h * Math.exp(-q * 1.55) * (0.45 + 0.65 * rg * sat(q * 1.6)) * (q < 3 ? 1 : 0);
    }
    return h - 0.05 * R * smooth(0.72, 1, e) - 0.012 * R;
  };
  const rough = R * 0.075 + 0.6 * L;
  const blocks = jointed(s, rnd.u() * 3);
  const f: Solid = (x, y, z) => {
    const t = top(x, y);
    if (z > t + 2) return Math.max(-R, (t - z) * 0.7);
    const r0 = Math.hypot(x, y) + 1e-6;
    const a = Math.atan2(y, x);
    const e = r0 / rim(a);
    const q = Math.min(1, e);
    const edge = (1 - e) * R * 0.85;
    if (edge < -0.4 * R) return edge;
    let d = T * 0.15 * (1 - q ** 6) ** 0.5
      + T * 0.30 * (1 - q ** 1.7) ** 0.85 * (0.8 + 0.5 * noise(x / (0.42 * R), y / (0.42 * R), 1.7, s + 31));
    for (const p of spur) {
      const u = x - p.x + p.lx * z;
      const v = y - p.y + p.ly * z;
      const g = Math.hypot(u, v) / p.w;
      if (g < 1) d = Math.max(d, 0.3 * T * (1 - q ** 2) + p.d * (1 - g) ** 0.8 * (1 - 0.5 * q ** 3));
    }
    const side = Math.min(edge, (z + d) * 0.46);
    let m = Math.min(t - z, side);
    if (Math.abs(m) > 0.17 * R + 4) return m;
    const deep = smooth(0, 0.05 * R, t - z);
    const wz = z + 0.05 * x + 0.5 * L * noise(x / (6 * L), y / (6 * L), z / (6 * L), s + 21);
    const b = wz / L + 0.7 * noise(0.3, 0.2, wz / (2.4 * L), s + 22);
    const bi = Math.floor(b);
    const bf = b - bi;
    const hb = hash4(bi, 0, 5, s) / 4294967296;
    const lip = Math.min(bf, 1 - bf);
    let c = R * (
      0.115 * blocks(x, y, z, 0.24 * R, 2.3, 51)
      + 0.060 * blocks(x, y, z, 0.105 * R, 1.7, 52)
      + 0.030 * noise(x / (0.3 * R), y / (0.3 * R), z / (0.45 * R), s + 41)
    ) + L * (
      0.55 * (hb - 0.5) * smooth(0, 0.1, lip)
      - 0.16 * smooth(0.09, 0, lip)
      + 0.55 * blocks(x, y, z, 1.5 * L, 0.8, 53)
    );
    if (detail > 0) {
      c += L * (
        0.26 * blocks(x, y, z, 0.55 * L, 0.9, 54)
        + 0.10 * noise(x / (0.35 * L), y / (0.35 * L), z / (0.35 * L), s + 43)
      );
    }
    m = Math.min(t - z, side + deep * c);
    return m;
  };
  return {
    f,
    top,
    rim,
    lo: [-1.5 * R, -1.5 * R, -T * 1.12],
    hi: [1.5 * R, 1.5 * R, 0.2 * R + (i.peak ? T * 0.75 : 0) + 6],
    rough,
  };
}

export function site(
  w: World,
  i: Isle,
  B: Body = body(i),
): Site & { edge: (x: number, y: number) => number; real: (x: number, y: number) => number } {
  const edge = (x: number, y: number) => Math.hypot(x, y) / B.rim(Math.atan2(y, x));
  const real = (x: number, y: number) => {
    let hi = B.top(x, y) + 1.5;
    let lo = hi - 7;
    if (B.f(x, y, lo) <= 0) return -1e4;
    for (let k = 0; k < 14; k++) {
      const m = (hi + lo) / 2;
      if (B.f(x, y, m) > 0) lo = m;
      else hi = m;
    }
    return (hi + lo) / 2;
  };
  return {
    seed: i.seed,
    cover: 0.93 * smooth(0.1, 0.5, w.wet),
    edge,
    real,
    land: (x, y) => smooth(0.99, 0.86, edge(x, y)) * smooth(-0.45, 0.05, noise(x / 60, y / 60, 4.4, i.seed & 255) + 0.25),
    at(x, y): Spot {
      const h = 0.8;
      const z = B.top(x, y);
      const gx = (B.top(x + h, y) - B.top(x - h, y)) / (2 * h);
      const gy = (B.top(x, y + h) - B.top(x, y - h)) / (2 * h);
      const e = edge(x, y);
      return {
        z,
        gx,
        gy,
        T: w.T - 0.0065 * Math.max(0, i.c[2]),
        wet: sat(w.wet - 0.12 * smooth(0.6, 1, e) + 0.06 * noise(x / 14, y / 14, 6, i.seed & 255)),
        soil: e > 0.99 ? 0 : sat(1.05 - 0.55 * Math.hypot(gx, gy)) * smooth(0.995, 0.93, e),
      };
    },
  };
}

// source: DERIVED, rain on top and fog combed by trees (one-third of cloud water caught)
export function supply(
  w: World,
  i: Isle,
  cloudWater = 4e-4,
  U = 7,
): { rain: number; comb: number; storm: number } {
  const A = 0.8 * Math.PI * i.R * i.R;
  const year = 5 * w.wet ** 1.5;
  return {
    rain: A * year * 0.6 / 3.156e7,
    comb: 0.33 * U * 2 * i.R * 22 * cloudWater / 1000,
    storm: A * 0.012 / 3600,
  };
}
