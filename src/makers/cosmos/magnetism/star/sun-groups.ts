// source: cloud/stars-look-3 core.py, field.py, star.py (radii, G, days)
import * as det from '../../../../core/math/det';

type V3 = [number, number, number];

export interface Pair {
  plus: V3;
  minus: V3;
  q: number;
  age: number;
  life: number;
  area: number;
  lat: number;
  uid: number;
}

const u32 = (x: number) => x >>> 0;
const lcg = (v: number) => u32(Math.imul(u32(v), 1664525) + 1013904223);

/** pcg3d of Jarzynski and Olano (2020). */
export function pcg3(a: number, b: number, c: number): V3 {
  let x = lcg(a), y = lcg(b), z = lcg(c);
  const stir = () => {
    x = u32(x + Math.imul(y, z));
    y = u32(y + Math.imul(z, x));
    z = u32(z + Math.imul(x, y));
  };
  stir();
  x = u32(x ^ x >>> 16);
  y = u32(y ^ y >>> 16);
  z = u32(z ^ z >>> 16);
  stir();
  return [x, y, z];
}

export function rand(seed: number, ...address: number[]): number {
  let a = seed;
  address.forEach((v, i) => { a = pcg3(a, v, 7919 * (i + 1))[0]; });
  return pcg3(a, 17, 91)[1] / 4294967296;
}

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const len = (v: V3) => Math.hypot(...v);
const unit = (v: V3): V3 => {
  const l = len(v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export interface Belts {
  count: (born: number) => number;
  lat: (born: number) => number;
  width: (born: number) => number;
  turn: (lat: number) => number;
  cycle: number;
  median: number;
  most: number;
  life?: number;
  peak?: number;
}

export function seedPairs(seed: number, day: number, b: Belts): Pair[] {
  const out: Pair[] = [];
  const life = b.life ?? 30;
  const peak = b.peak ?? 3000;
  const first = Math.floor((day - 3 * life) / life);
  for (let s = first; s < first + 5; s++) {
    const n = Math.trunc(b.count((s + .5) * life) * 1.15 + rand(seed, s, 1));
    for (let i = 0; i < n; i++) {
      const u = Array.from({ length: 8 }, (_, k) => rand(seed, s, i, k + 2)) as [
        number, number, number, number, number, number, number, number,
      ];
      const born = (s + u[0]) * life;
      const age = day - born;
      const g = Math.sqrt(-2 * Math.log(Math.max(u[1], 1e-9))) * Math.cos(2 * Math.PI * u[2]);
      const area = Math.min(b.median * Math.exp(.9 * g), b.most);
      const own = life * (.45 + .55 * Math.min(Math.sqrt(area / b.median), 3));
      if (age < 0 || age > own) continue;
      const north = u[3] < .5 ? 1 : -1;
      const h = Math.sqrt(-2 * Math.log(Math.max(u[4], 1e-9))) * Math.cos(2 * Math.PI * u[5]);
      const lat = clamp(b.lat(born) + b.width(born) * h, .02, 1.5) * north;
      const lon = 2 * Math.PI * u[6] + b.turn(lat) * day;
      const a = area * Math.max(Math.min(age / (.12 * own), 1) * Math.min((own - age) / (.5 * own), 1), 0);
      if (a < 1e-6) continue;
      const rho = Math.sqrt(4 * Math.PI * (a / 2) / Math.PI);
      const d = Math.min(rho / 1.23, .35);
      const sep = Math.max(3 * rho, .02) * (.7 + .8 * u[7]) * (.6 + .4 * Math.min(age / (.3 * own), 1));
      const tilt = .56 * Math.sin(Math.abs(lat)) * north + .25 * (Math.abs(h) < 1.5 ? h : 0);
      const e: V3 = [-Math.sin(lon), Math.cos(lon), 0];
      const up: V3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
      const nn: V3 = [
        up[1] * e[2] - up[2] * e[1],
        up[2] * e[0] - up[0] * e[2],
        up[0] * e[1] - up[1] * e[0],
      ];
      const lead = e.map((x, k) => x * Math.cos(tilt) - nn[k]! * Math.sin(tilt));
      const sign = north * (((Math.floor(born / b.cycle) % 2) + 2) % 2 === 0 ? 1 : -1);
      const at = (w: number) => unit(up.map((x, k) => x + w * lead[k]! * sep / 2) as V3).map(x => x * (1 - d)) as V3;
      const A = at(1);
      const B = at(-1);
      out.push({
        plus: sign > 0 ? A : B,
        minus: sign > 0 ? B : A,
        q: peak * d * d,
        age,
        life: own,
        area: a,
        lat,
        uid: Math.trunc(rand(seed, s, i, 40) * 1e6),
      });
    }
  }
  return out;
}

export interface StarBelts {
  teff: number;
  period: number;
  rossby: number;
  cover: number;
  cycle: number;
  convective: number;
}

export function starPairs(seed: number, day: number, s: StarBelts): Pair[] {
  if (s.cover <= 1e-7) return [];
  const phase = (b: number) => ((b / s.cycle) % 1 + 1) % 1;
  const polar = s.convective ? smoothstep(4, 2, s.period) : 0;
  const full = smoothstep(1, .2, s.rossby);
  const rad = Math.PI / 180;
  let median = 1.2e-4;
  let most = .012;
  let n = s.cover / 2.2e-4;
  if (n > 26) {
    median *= n / 26;
    most = .05;
    n = 26;
  }
  const shear = Math.min(s.teff / 5772, 1.6) * s.convective * Math.min(1, 25.4 / s.period);
  return seedPairs(seed, day, {
    cycle: s.cycle,
    median,
    most,
    width: () => 5 * rad + .22 * polar,
    lat: b => rad * (6 + 22 * Math.exp(-2.6 * phase(b))) * (1 - polar) + 1.05 * polar,
    count: b => n * (full + (1 - full) * 2.2 * Math.sin(Math.PI * Math.min(phase(b) / .95, 1)) ** 2 * Math.exp(.8 * (.4 - phase(b)))),
    turn: lat => {
      const q = Math.sin(lat) ** 2;
      return -rad * (2.396 * q + 1.787 * q * q) * shear;
    },
  });
}

export interface Draw { u(): number; n(): number }

function shares(d: Draw, n: number, strength: number): number[] {
  // Gamma numbers after Marsaglia and Tsang (2000); under 1 through the next one up.
  const gamma = (k: number): number => {
    if (k < 1) return gamma(k + 1) * Math.pow(Math.max(d.u(), 1e-12), 1 / k);
    const a = k - 1 / 3;
    const c = 1 / Math.sqrt(9 * a);
    for (;;) {
      const x = d.n();
      const v = (1 + c * x) ** 3;
      if (v > 0 && Math.log(Math.max(d.u(), 1e-12)) < .5 * x * x + a - a * v + a * Math.log(v)) return a * v;
    }
  };
  const g = Array.from({ length: n }, () => gamma(strength));
  const all = g.reduce((x, y) => x + y, 0);
  return g.map(x => x / all);
}

export interface SunPole { at: V3; q: number }

// source: cloud/stars-look-3 look.py groups
export function groupOf(p: Pair, d: Draw, peak = 3000): SunPole[] {
  const out: SunPole[] = [];
  const first = d.u() < .5;
  const lead = first ? p.plus : p.minus;
  const trail = first ? p.minus : p.plus;
  const sign = first ? 1 : -1;
  const a = unit(lead);
  const b = unit(trail);
  const sep = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const mid = unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
  const ax = unit([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);
  const sd: V3 = [
    mid[1] * ax[2] - mid[2] * ax[1],
    mid[2] * ax[0] - mid[0] * ax[2],
    mid[0] * ax[1] - mid[1] * ax[0],
  ];
  const put = (from: V3, along: number, aside: number, share: number, top: number, s: number) => {
    const q = p.q * share;
    const deep = Math.max(Math.sqrt(Math.max(q / top, 1e-10)), 2.5e-3);
    const displaced = from.map((x, k) => x + (ax[k]! * along + sd[k]! * aside) * sep) as V3;
    out.push({ at: unit(displaced).map(x => x * (1 - deep)) as V3, q: s * q });
  };
  const near = (mean: number, wide: number) => mean + wide * d.n();
  put(a, 0, 0, .56, peak * .95, sign);
  for (const s of shares(d, 3, 1.2)) put(a, near(-.1, .22), near(0, .24), s * .20, 2600, sign);
  for (const s of shares(d, 4, 1)) put(a, near(-.15, .33), near(0, .36), s * .24, 420, sign);
  const parts = Array.from({ length: 7 }, () => Math.pow(1 - d.u(), -1 / 1.1) - 1 + .15).sort((x, y) => y - x);
  const all = parts.reduce((x, y) => x + y, 0);
  parts.forEach((s, k) => put(b, near(.16, .26), near(0, .27), s / all * .52, k < 5 ? 2700 : 1500, -sign));
  for (const s of shares(d, 6, 1)) put(b, near(0, .45), near(0, .42), s * .48, 380, -sign);
  put(mid, near(.1, .12), near(0, .3), .06, 1700, -sign);
  put(mid, near(-.1, .12), near(0, .3), .06, 1700, sign);
  return out;
}

// source: cloud/stars-look-3 look.py Look
export const mirrored = (pairs: readonly Pair[], rss: number): SunPole[] =>
  pairs.flatMap(p => ([[p.plus, 1], [p.minus, -1]] as const).map(([c, s]) => {
    const r = len(c);
    return {
      at: c.map(x => x * rss * rss / (r * r)) as V3,
      q: -s * p.q * 1.06 * rss / r,
    };
  }));

// source: cloud/stars-look-3 spots.py SpotSet
export interface SpotLaw {
  cover: number;
  belts: readonly [number, number];
  polar: number;
  size: number;
  life?: number;
  // source: Watson et al. (2006, 2007), AE Aqr & BV Cen
  facing?: number;
}

export interface SpotPlace { at: V3; radius: number }

const poisson = (d: Draw, mean: number) => {
  const l = det.exp(-mean);
  let k = 0;
  let p = d.u();
  while (p > l) {
    k++;
    p *= d.u();
  }
  return k;
};

const crossed = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

// source: cloud/stars-look-3 spots.py (peak 3000 G)
export function spotSet(
  law: SpotLaw,
  days: number,
  poleLon: number,
  chance: (...address: number[]) => Draw,
): { spots: SpotPlace[]; poles: { at: V3; strength: number }[] } {
  const spots: SpotPlace[] = [];
  const poles: { at: V3; strength: number }[] = [];
  const life = law.life ?? 60;
  const want = law.cover * 4 * Math.PI;
  const rad = Math.PI / 180;
  const dir = (lat: number, lon: number): V3 => [
    det.cos(lat) * det.cos(lon),
    det.cos(lat) * det.sin(lon),
    det.sin(lat),
  ];
  const off = (at: V3, e: V3, x: number, f: V3, y: number): V3 =>
    [0, 1, 2].map(k => at[k]! + e[k]! * x + f[k]! * y) as V3;
  const pole = (at: V3, r: number, sign: number, peak: number) => {
    const deep = Math.min(r / Math.sqrt(Math.max(det.pow(peak / 750, 2 / 3) - 1, .05)), .5);
    poles.push({
      at: unit(at).map(x => x * (1 - deep)) as V3,
      strength: sign * peak / 3000 * deep * deep,
    });
  };
  const spot = (d: Draw, at: V3, r: number, sign: number, broken: number) => {
    const e = unit(crossed([0, 0, 1], at));
    const f = crossed(at, e);
    const n = 1 + poisson(d, 3.2 * broken + .6);
    const s = shares(d, n, broken > .5 ? 1.2 : .6).sort((x, y) => y - x);
    const wide = (.34 + .75 * broken) * r;
    spots.push({ at: unit(at), radius: r });
    s.forEach((a, i) => {
      const x = d.n() * wide;
      const y = d.n() * wide;
      pole(i ? off(at, e, x, f, y) : at, r * Math.sqrt(a) * .98, sign, 2900 - 500 * +(i > 1));
    });
    for (let i = poisson(d, 2 + 4 * broken); i > 0; i--) {
      const x = d.n() * 1.7 * r;
      const y = d.n() * 1.7 * r;
      pole(off(at, e, x, f, y), r * (.07 + .11 * d.u()), sign, 2000);
    }
  };
  const group = (d: Draw, lat: number, lon: number, r: number) => {
    const h = lat >= 0 ? 1 : -1;
    const tilt = .27 * lat + h * rad * 12 * d.n();
    const sep = r * (2.9 + 1.7 * d.u());
    const m = dir(lat, lon);
    const e = unit(crossed([0, 0, 1], m));
    const n = crossed(m, e);
    const ax = e.map((x, k) => det.cos(tilt) * x - det.sin(tilt) * n[k]!) as V3;
    const side = crossed(m, ax);
    spot(d, unit(off(m, ax, .5 * sep, side, 0)), r, h, .15);
    const rest = .55 + .4 * d.u();
    shares(d, 4, .9).sort((x, y) => y - x).forEach((a, i) => {
      const x = d.n() * .55 * r * (i + .4);
      const y = d.n() * .55 * r * (i + .4);
      const b = off(m, ax, -.5 * sep, side, 0);
      spot(d, unit(off(b, e, x * 1.3, n, y)), Math.max(r * rest * Math.sqrt(a), .12 * r), -h, .6);
    });
    for (let i = 0; i < 9; i++) {
      const x = d.n() * r * 2.6;
      const y = d.n() * r * 1.2;
      pole(off(m, ax, x, side, y), r * .3, x > 0 ? h : -h, 420);
    }
  };
  let got = 0;
  if (law.polar) {
    const r = Math.sqrt(law.polar * want / Math.PI);
    spot(chance(5), dir(72 * rad, poleLon), r, 1, .5);
    got += Math.PI * r * r;
  }
  for (let k = 0; got < want && k < 400; k++) {
    const slot = chance(11, k);
    const r = Math.min(law.size * det.exp(.55 * slot.n()), .35 * Math.sqrt(want));
    const age = days / life + slot.u();
    const gen = Math.floor(age);
    const f = age - gen;
    const d = chance(12, k, gen);
    const grow = Math.min(1, f / .12) * Math.min(1, (1 - f) / .5);
    const [lo, hi] = law.belts;
    let lat = rad * clamp((lo + hi) / 2 + (hi - lo) / 2.6 * d.n(), lo - 6, hi + 12) * (d.u() < .5 ? 1 : -1);
    let lon = 2 * Math.PI * d.u();
    if (law.facing !== undefined && d.u() < .5) {
      lon = law.facing + .55 * d.n();
      lat *= .2 + .8 * d.u();
    }
    got += Math.PI * r * r * 2.5;
    if (grow > 1e-3) group(d, lat, lon, r * Math.sqrt(grow));
  }
  return { spots, poles };
}
