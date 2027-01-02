import { type Vector3, Rand, clamp, cross, dot, fbm, hash4, mix, noise, sat, sector, fromSector, smooth, faceU, faceV, unit, add, scale } from './core.ts';
import { type ClimateIn, balance, type Climate, windEast, zonalRain, zonalT } from './climate.ts';
import { type CraterLaw, exposure } from './relief/craters.ts';

export type Kind = 'earth' | 'mars' | 'moon' | 'ice' | 'lava' | 'ocean' | 'rock';
export interface World {
  kind: Kind; name: string; R: number; g: number; seed: number;
  sea: boolean; wind: number;
  star: { T: number; flux: number; radius: number };
  craters: CraterLaw | null; age: number;
  top: number; bottom: number;
  climate?: ClimateIn; zonal?: Climate; rain?: Float32Array[]; plates?: Plate[]; shift?: number;
  axis: Vector3;
}
export const WORLD_FIELDS = { h: 0, relief: 1, T: 2, rain: 3, n1: 4, sand: 5, flood: 6, aux: 7 } as const;
export const FIELDS = 8;
export interface Plate { c: Vector3; w: Vector3; land: number }

const SUN = { T: 5772, flux: 1361, radius: 0.00465 };

export function makeWorlds(): Record<Kind, World> {
  const base = { sea: false, wind: 0, axis: [0, 0, 1] as Vector3 };
  return {
    earth: {
      ...base, kind: 'earth', name: 'Earth-like', R: 6.371e6, g: 9.81, seed: 21, sea: true, wind: 7, star: SUN,
      craters: null, age: 0.3, top: 9000, bottom: -11000,
      climate: { flux: 1361, tilt: 0.409, A: 203.3, B: 2.09, D: 0.6, ocean: 0.71, clouds: 0.6, spin: 1 },
    },
    mars: {
      ...base, kind: 'mars', name: 'Mars-like', R: 3.3895e6, g: 3.71, seed: 4,
      star: { T: 5772, flux: 589, radius: 0.00305 },
      craters: { g: 3.71, ice: false, mars: true, wear: 6, dmin: 6 },
      age: 3.85, top: 23000, bottom: -10000, axis: unit([0.25, -0.1, 0.95]),
    },
    moon: {
      ...base, kind: 'moon', name: 'Moon-like', R: 1.7374e6, g: 1.62, seed: 9, star: SUN,
      craters: { g: 1.62, ice: false, mars: false, wear: 1, dmin: 0 },
      age: 4.07, top: 11000, bottom: -10000, axis: unit([0.8, -0.55, 0.2]),
    },
    ice: {
      ...base, kind: 'ice', name: 'Icy moon', R: 1.5608e6, g: 1.314, seed: 12,
      star: { T: 5772, flux: 50.3, radius: 0.00089 },
      craters: { g: 1.314, ice: true, mars: false, wear: 1, dmin: 0 },
      age: 0.06, top: 1600, bottom: -1600,
    },
    lava: {
      ...base, kind: 'lava', name: 'Lava world', R: 8.0e6, g: 13, seed: 30,
      star: { T: 5200, flux: 3.18e5, radius: 0.0874 },
      craters: null, age: 0.05, top: 7000, bottom: -4000, axis: [1, 0, 0],
    },
    ocean: {
      ...base, kind: 'ocean', name: 'Ocean world', R: 9.8e6, g: 13.6, seed: 17, sea: true, wind: 11,
      star: { T: 6100, flux: 1500, radius: 0.0042 },
      craters: null, age: 0.3, top: 60, bottom: -30000,
      climate: { flux: 1500, tilt: 0.3, A: 215, B: 2.0, D: 0.55, ocean: 1, clouds: 0.62, spin: 0.8 },
    },
    rock: {
      ...base, kind: 'rock', name: 'Small irregular body', R: 9000, g: 0.006, seed: 3, star: SUN,
      craters: { g: 0.5, ice: false, mars: false, wear: 0.6, dmin: 0 },
      age: 3.6, top: 9000, bottom: -6000,
    },
  };
}

export const WORLDS: Record<Kind, World> = makeWorlds();
export const relief = (g: number) => 9.81 / g;

export const warpV = (d: Vector3, f: number, a: number, s: number): Vector3 => {
  const q = scale(d, f); let x = 0, y = 0, z = 0, k = 1;
  for (let o = 0; o < 3; o++, k *= 2) {
    x += noise(q[0] * k, q[1] * k, q[2] * k, s + o) / k;
    y += noise(q[0] * k + 31, q[1] * k, q[2] * k, s + 7 + o) / k;
    z += noise(q[0] * k, q[1] * k + 17, q[2] * k, s + 13 + o) / k;
  }
  return unit([d[0] + a * x, d[1] + a * y, d[2] + a * z]);
};

export function makePlates(w: World): Plate[] {
  const r = new Rand(w.seed * 7 + 1), out: Plate[] = [];
  for (let i = 0; i < 600 && out.length < 15; i++) {
    const c = r.dir(); if (out.some(p => dot(p.c, c) > 0.86)) continue;
    out.push({ c, w: scale(r.dir(), 0.4 + 0.9 * r.u()), land: r.u() < 0.45 ? 1 : 0 });
  }
  return out;
}

export const tect = { land: 0, age: 0, belt: 0, trench: 0, rift: 0, along: 0, sure: 0 };
function tectonics(w: World, d: Vector3): void {
  const P = w.plates!, q = warpV(d, 3.1, 0.07, w.seed + 40), W = P.map(p => Math.acos(clamp(dot(p.c, q), -1, 1)));
  let i = 0; for (let j = 1; j < P.length; j++) if (W[j]! < W[i]!) i = j;
  let ws = 0, land = 0, age = 120, belt = 0, trench = 0, rift = 0, along = 0, top = 0, next = 0;
  for (let j = 0; j < P.length; j++) {
    const e = Math.exp(-(W[j]! - W[i]!) / 2 * w.R / 2.5e5);
    if (e > 1e-6) { ws += e; land += e * P[j]!.land; }
  }
  for (let a = 0; a < P.length; a++) {
    if ((W[a]! - W[i]!) * w.R > 8e6) continue;
    const va = cross(P[a]!.w, d);
    for (let j = a + 1; j < P.length; j++) {
      const far = (Math.max(W[a]!, W[j]!) - W[i]!) * w.R; if (far > 8e6) continue;
      const b = Math.abs(W[j]! - W[a]!) / 2 * w.R;
      const near = Math.exp(-far / 1.5e6);
      const third = Math.exp(-(Math.min(W[a]!, W[j]!) - W[i]!) * w.R / 3e5);
      const n = unit(add(P[j]!.c, scale(P[a]!.c, -1))), vj = cross(P[j]!.w, d);
      const closeCmYr = (dot(va, n) - dot(vj, n)) * 6;
      if (closeCmYr < 0) {
        age = Math.min(age, (b + far - 2 * b * (third > 0.999 ? 1 : 0)) / (Math.max(-closeCmYr, 0.7) / 2 * 1e4));
        rift = Math.max(rift, third * Math.exp(-((b / 6e4) ** 2)) * sat(-closeCmYr / 3));
      } else {
        const k = 1.35 * near * third * sat(closeCmYr / 6) * Math.exp(-(((b - 2.2e5) / 2.6e5) ** 2));
        belt += k;
        if (k > top) { next = top; top = k; along = b; } else if (k > next) next = k;
        trench = Math.max(trench, third * sat(closeCmYr / 3) * Math.exp(-((b / 5e4) ** 2)));
      }
    }
  }
  tect.sure = top > 0 ? smooth(0.05, 0.4, (top - next) / top) : 0;
  tect.land = land / ws; tect.age = age; tect.belt = Math.min(belt, 1.2);
  tect.trench = trench; tect.rift = rift; tect.along = along;
}

export const plateAt = (w: World, d: Vector3): Plate => {
  let b = w.plates![0]!;
  for (const p of w.plates!) if (dot(p.c, d) > dot(b.c, d)) b = p;
  return b;
};

const continent = (w: World, d: Vector3) => {
  tectonics(w, d);
  return 0.9 * (tect.land - 0.45) + 0.55 * fbm(d, 1.1, 1, 0.72, 0.002, w.seed + 60);
};

export function earthHeightFrom(
  w: World,
  d: Vector3,
  cont: number,
  t: { age: number; belt: number; trench: number; rift: number },
  bare = false,
): { h: number; belt: number; land: number; inland: number } {
  const c = cont - w.shift!, land = smooth(-0.12, 0.05, c);
  const old = Math.max(0, noise(d[0] * 5, d[1] * 5, d[2] * 5, w.seed + 71))
    * Math.max(0, 1 - Math.abs(noise(d[0] * 3, d[1] * 3, d[2] * 3, w.seed + 70)) * 2.2);
  const belt = land * Math.min(1.1, t.belt * 1.15 + 0.22 * old + 0.03);
  const floor = -Math.min(5200, 2500 + 215 * Math.sqrt(t.age)) - 4200 * t.trench
    + 250 * fbm(d, 0.05, 1, 0.8, 0.02, w.seed + 81);
  const inland = 60 + 520 * smooth(0, 0.9, c) + (bare ? 0 : 2300) * belt * smooth(0.0, 0.16, c)
    + 130 * fbm(d, 0.14, 1, 0.8, 0.02, w.seed + 80) * smooth(0, 0.25, c) - 700 * t.rift * land;
  const shelf = mix(-160, inland, smooth(-0.03, 0.03, c));
  return { h: mix(floor, shelf, land), belt, land, inland: c };
}

export function earthHeight(w: World, d: Vector3, bare = false): { h: number; belt: number; land: number; inland: number } {
  return earthHeightFrom(w, d, continent(w, d), tect, bare);
}

const N = 96;
export function prepareWith(
  w: World,
  continentFn: (w: World, d: Vector3) => number,
  heightFn: (w: World, d: Vector3) => number,
): World {
  if (w.rain || w.shift !== undefined) return w;
  if (w.climate) w.zonal = balance(w.climate);
  if (w.kind !== 'earth') { w.shift = 0; return w; }
  w.plates = makePlates(w);
  const r = new Rand(99), v: number[] = [];
  for (let i = 0; i < 6000; i++) v.push(continentFn(w, r.dir()));
  v.sort((a, b) => a - b); w.shift = v[Math.floor(0.71 * v.length)]!;
  const hm: Float32Array[] = [], P: Float32Array[] = [];
  for (let f = 0; f < 6; f++) {
    const m = new Float32Array(N * N);
    for (let k = 0; k < N * N; k++) m[k] = heightFn(w, faceDir(f, k));
    hm.push(m);
  }
  const H = (d: Vector3) => mapAt(hm, d);
  for (let f = 0; f < 6; f++) {
    const m = new Float32Array(N * N);
    for (let k = 0; k < N * N; k++) {
      const d = faceDir(f, k), e = windEast(d[2], w.climate!.spin), east = unit([-d[1] + 1e-9, d[0], 0]);
      let wet = 0, ws = 0, high = 0; const h0 = Math.max(0, H(d));
      for (let s = 1; s <= 8; s++) {
        const q = unit(add(d, scale(east, -e * s * 0.055)));
        const hq = H(q), ww = Math.exp(-s / 4) * Math.exp(-Math.max(0, high - 900) / 900);
        wet += ww * (hq < 0 ? 1 : 0.12); ws += Math.exp(-s / 4); high = Math.max(high, hq - h0 * 0.5);
      }
      const T = zonalT(w.zonal!, d[2]) - 273.15, lift = 1 + 0.9 * sat(h0 / 1500) * sat(wet / ws * 1.5);
      m[k] = zonalRain(d[2], w.climate!.spin) * mix(0.1, 1.15, sat(wet / ws * 1.35)) * lift
        * Math.exp(clamp(T - 15, -40, 12) * 0.035);
    }
    P.push(m);
  }
  w.rain = P;
  return w;
}

export function prepare(w: World): World {
  return prepareWith(w, continent, (world, d) => earthHeight(world, d).h);
}

function faceDir(f: number, k: number): Vector3 {
  const u = ((k % N) + 0.5) / N * 2 - 1, v = (Math.floor(k / N) + 0.5) / N * 2 - 1, s = f & 1 ? -1 : 1;
  return unit(f < 2 ? [s, u, v] : f < 4 ? [v, s, u] : [u, v, s]);
}

export function mapAt(m: Float32Array[], d: Vector3): number {
  const f = sector(d), w = Math.max(Math.abs(d[0]), Math.abs(d[1]), Math.abs(d[2]));
  const x = clamp((faceU() / w + 1) / 2 * N - 0.5, 0, N - 1.001);
  const y = clamp((faceV() / w + 1) / 2 * N - 0.5, 0, N - 1.001);
  const i = Math.floor(x), j = Math.floor(y), a = m[f]!;
  return mix(
    mix(a[j * N + i]!, a[j * N + i + 1]!, x - i),
    mix(a[j * N + N + i]!, a[j * N + N + i + 1]!, x - i),
    y - j,
  );
}
void fromSector;

const at = (seed: number, k: number): Vector3 => new Rand(hash4(k, 3, 1, seed)).dir();

export function macroEarth(
  w: World,
  d: Vector3,
  e: { h: number; belt: number; land: number },
  o: Float64Array,
  i: number,
): void {
  const s = w.seed;
  const h = e.h;
  const rel = e.belt * smooth(-100, 500, e.h) + 0.012 * e.land;
  const T = zonalT(w.zonal!, d[2]) + 1.5 * noise(d[0] * 4, d[1] * 4, d[2] * 4, s + 90);
  const rain = mapAt(w.rain!, d) * Math.exp(0.22 * noise(d[0] * 9, d[1] * 9, d[2] * 9, s + 91));
  const sand = smooth(0.24, 0.1, rain)
    * smooth(0.2, 1.0, noise(d[0] * 14, d[1] * 14, d[2] * 14, s + 92))
    * smooth(0.25, 0.08, rel)
    * smooth(20, 200, h);
  o[i] = h; o[i + 1] = rel; o[i + 2] = T; o[i + 3] = rain;
  o[i + 4] = exposure(w.age); o[i + 5] = sand; o[i + 6] = 0; o[i + 7] = e.land;
}

export function macroWith(
  w: World,
  d: Vector3,
  o: Float64Array,
  i: number,
  earthFn: (w: World, d: Vector3) => { h: number; belt: number; land: number },
  moonFn: (w: World, d: Vector3, o: Float64Array, i: number) => void,
): void {
  const s = w.seed;
  let h = 0, rel = 0, T = 250, rain = 0, n1 = exposure(w.age), sand = 0, flood = 0, aux = 0;
  switch (w.kind) {
    case 'earth': macroEarth(w, d, earthFn(w, d), o, i); return;
    case 'moon': moonFn(w, d, o, i); return;
    case 'mars': {
      const q = warpV(d, 2.2, 0.16, s), side = dot(q, w.axis), low = smooth(0.03, 0.17, side - 0.12);
      h = mix(1800, -3900, low) + mix(500, 180, low) * fbm(d, 0.7, 1, 0.8, 0.02, s + 5);
      n1 = exposure(mix(3.85, 3.25, low)); rel = mix(0.16, 0.02, low);
      const b = unit([-0.62, -0.75, 0.12]), a = Math.acos(clamp(dot(d, b), -1, 1));
      const bulge = Math.exp(-((a / 0.62) ** 2));
      h += 5600 * bulge; n1 = mix(n1, exposure(2.6), smooth(0.25, 0.7, bulge)); rel *= 1 - 0.8 * smooth(0.2, 0.7, bulge);
      const [e1, e2] = [unit(cross([0, 0, 1], b)), unit(cross(b, unit(cross([0, 0, 1], b))))];
      const V: [number, number, number, number][] = [
        [-0.46, 0.3, 15500, 0.088], [-0.05, -0.12, 11500, 0.062], [0.03, 0.05, 10500, 0.058],
        [0.12, 0.22, 11000, 0.064], [-0.1, 0.62, 5200, 0.12],
      ];
      for (const [x, y, H, r] of V) {
        const c = unit(add(b, add(scale(e1, x), scale(e2, y))));
        const t = Math.acos(clamp(dot(d, c), -1, 1)) / r * (1 + 0.05 * noise(d[0] * 20, d[1] * 20, d[2] * 20, s + 33));
        if (t < 1.25) {
          const cone = t < 1 ? H * (1 - t) ** 0.85 : 0;
          const cal = smooth(0.17, 0.13, t) * H * 0.13 + smooth(0.09, 0.07, t) * H * 0.04;
          h += Math.min(cone, H * (1 - 0.14) ** 0.85) - cal;
          n1 = mix(n1, exposure(0.6), smooth(1.1, 0.95, t));
          rel *= smooth(0.9, 1.2, t);
        }
      }
      const p = unit(cross(b, unit(add(e1, scale(e2, -0.12)))));
      const along = Math.atan2(dot(d, unit(cross(p, b))), dot(d, b));
      const wob = 0.016 * noise(d[0] * 9, d[1] * 9, d[2] * 9, s + 55) + 0.008 * noise(d[0] * 23, d[1] * 23, d[2] * 23, s + 56);
      const off = Math.asin(clamp(dot(d, p), -1, 1)) + wob;
      const half = 0.028 * smooth(0.3, 0.55, along) * smooth(1.32, 0.9, along) * (1 + 0.45 * noise(along * 9, 0.5, 0.5, s + 57));
      const bite = half > 0.001
        ? 0.0032 * noise(d[0] * 90, d[1] * 90, d[2] * 90, s + 65) + 0.0016 * Math.abs(noise(d[0] * 260, d[1] * 260, d[2] * 260, s + 66))
        : 0;
      const cut = half > 0.001 ? smooth(half + 0.0035, half - 0.0055, Math.abs(off) + bite) : 0;
      h -= 6800 * cut * smooth(0.3, 0.6, along); aux = cut; n1 = mix(n1, exposure(0.7), cut);
      rel = Math.max(rel, 0.55 * smooth(0, 0.2, cut) * smooth(1, 0.7, cut));
      T = 215 - 55 * d[2] * d[2];
      const cap = smooth(0.965, 0.985, Math.abs(d[2]) + 0.006 * noise(d[0] * 25, d[1] * 25, d[2] * 25, s + 58));
      h += 2200 * cap; n1 *= 1 - 0.999 * cap; flood = cap; rel *= 1 - cap;
      sand = smooth(1.1, 2.1,
        0.8 * noise(d[0] * 9, d[1] * 9, d[2] * 9, s + 59) + 0.75 * noise(d[0] * 34, d[1] * 34, d[2] * 34, s + 60) + 1.2 * cut,
      ) * (1 - cap) * 0.9;
      rain = 0; break;
    }
    case 'ice': {
      const c = noise(d[0] * 3.3, d[1] * 3.3, d[2] * 3.3, s + 1)
        + 0.6 * noise(d[0] * 9, d[1] * 9, d[2] * 9, s + 2)
        + 0.35 * noise(d[0] * 27, d[1] * 27, d[2] * 27, s + 3);
      aux = smooth(1.0, 1.25, c); h = 130 * fbm(d, 0.35, 1, 0.8, 0.03, s + 5) - 90 * aux;
      T = 50 + 52 * (1 - d[2] * d[2]) ** 0.125; rel = 1;
      flood = smooth(-0.4, 1.4, noise(d[0] * 1.6, d[1] * 1.6, d[2] * 1.6, s + 6)); break;
    }
    case 'lava': {
      const mu = dot(d, w.axis), day = w.star.T * Math.sqrt(w.star.radius);
      T = Math.max(day * Math.max(mu + 0.03, 0) ** 0.25 * 0.985, 45);
      h = 900 * fbm(d, 0.8, 1, 0.75, 0.02, s + 5) + 250 * noise(d[0] * 11, d[1] * 11, d[2] * 11, s + 4);
      rel = 0.12 + 0.3 * smooth(0.4, 1.4, noise(d[0] * 4, d[1] * 4, d[2] * 4, s + 6));
      for (let k = 0; k < 26; k++) {
        const c = at(s, k), r = 0.03 + 0.05 * (hash4(k, 1, 1, s) & 255) / 255;
        const t = Math.acos(clamp(dot(d, c), -1, 1)) / r * (1 + 0.1 * noise(d[0] * 18, d[1] * 18, d[2] * 18, s + 9));
        if (t < 1) {
          h += 4200 * (r / 0.08) * (Math.min((1 - t) ** 1.1, 0.88)) - 700 * smooth(0.11, 0.08, t);
          aux = Math.max(aux, smooth(0.1, 0.075, t));
        }
      }
      const melt = smooth(1340, 1400, T + 40 * noise(d[0] * 13, d[1] * 13, d[2] * 13, s + 10));
      flood = Math.max(melt, smooth(-650, -750, h) * 0.999);
      h = mix(h, Math.min(h, -700), flood); if (flood > 0.5) h = -700;
      aux = Math.max(aux, flood); rel *= 1 - flood; break;
    }
    case 'ocean':
      h = -12000;
      T = zonalT(w.zonal!, d[2]) + 2.5 * noise(d[0] * 4, d[1] * 4, d[2] * 4, s + 90);
      rain = zonalRain(d[2], 0.8); break;
    case 'rock': {
      const [a, b, c] = [1.75, 0.92, 0.8], r = 1 / Math.hypot(d[0] / a, d[1] / b, d[2] / c);
      const waist = 1 - 0.2 * Math.exp(-(((d[0] * r - 0.12) / 0.42) ** 2));
      const l = r * waist * (1 + 0.075 * fbm(d, 1.1, 1, 0.9, 0.05, s + 5));
      h = w.R * 0.82 * l - w.R; rel = 1; T = 250; break;
    }
  }
  o[i] = h; o[i + 1] = rel; o[i + 2] = T; o[i + 3] = rain; o[i + 4] = n1; o[i + 5] = sand; o[i + 6] = flood; o[i + 7] = aux;
}

export function macro(w: World, d: Vector3, o: Float64Array, i = 0): void {
  macroWith(w, d, o, i, earthHeight, moonFields);
}

export function moonFields(world: World, from: Vector3, out: Float64Array, idx: number): void {
  // source: ESTIMATE, blocks of crust some tens of kilometres wide stand a little aside from one another, so no edge of high land runs smooth, and no shore before it
  const s = world.seed, dir = warpV(warpV(from, 30, 0.01, s + 12), 110, 0.0035, s + 13), q = warpV(dir, 2.6, 0.1, s), side = dot(q, world.axis);
  const m = fbm(q, 0.9, 1, 0.8, 0.03, s + 3) + 1.5 * side;
  // source: Wilhelms 1987, seas cover 30 percent of the Moon's near side and 2 of its far side; ESTIMATE, the crust is thinner there and the land, afloat on the mantle, 2 to 4 km lower; how thin it is here from 0 to 1
  const flood = smooth(-0.6, 1.4, m);
  const h = 1500 * fbm(dir, 1.2, 1, 0.9, 0.05, s + 6) + 1100 - 2900 * flood;
  const n1 = exposure(world.age);
  const aux = exposure(3.3 + 0.12 * noise(dir[0] * 4, dir[1] * 4, dir[2] * 4, s + 9));
  // source: OURS, how high lava rose, m: no one level, for the melt under each region had its own pressure. ESTIMATE, so that ten moons of ten seeds have on average the share of seas that the Moon has
  const sand = -1400 + 450 * noise(dir[0] * 2, dir[1] * 2, dir[2] * 2, s + 11);
  out[idx] = h; out[idx + 1] = 1; out[idx + 2] = 250; out[idx + 3] = 0;
  out[idx + 4] = n1; out[idx + 5] = sand; out[idx + 6] = flood; out[idx + 7] = aux;
}
