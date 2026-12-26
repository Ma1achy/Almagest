/**
 * Small worlds for the tests and the clips of solid-ground. They are scenery to walk on, not a proposal for how land is made: plain noise,
 * bowls, one kind of cliff. What matters is that each says how high it can be within a reach, by a proof and not by a measurement.
 */
import { direction, faceOf, nodeAt } from '../../src/photometric/body/land/cube';
import { hash4 } from '../../src/photometric/body/land/noise';
import { Ground, type Matter, type Relief } from '../../src/engine/solid/ground';
import { upright, type Shape } from '../../src/engine/solid/shapes';
import { group, type Contents, type Group, type Strewn } from '../../src/engine/solid/space';
import { add, along, cross, dot, len, mul, sub, unit, type V3 } from '../../src/engine/solid/vec';

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const at = (h: number) => h / 2147483648 - 1;
/** Noise between -1 and 1 from numbers at the corners of a lattice. It climbs by at most STEEP a cell. */
export function values(x: number, y: number, z: number, seed: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = fade(x - i), v = fade(y - j), w = fade(z - k);
  let s = 0;
  for (let c = 0; c < 8; c++) { const a = c & 1, b = (c >> 1) & 1, d = c >> 2; s += at(hash4(i + a, j + b, k + d, seed)) * (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w); }
  return s;
}
/** 2 x 1.875 along each axis, sqrt 3 of it for all three. */
export const STEEP = 6.4951905283832905;
const step = (x: number) => { const t = x < 0 ? 0 : x > 1 ? 1 : x; return t * t * (3 - 2 * t); };

export interface Made {
  seed: number; radiusM: number;
  /** Waves of length l, m, and height a. `ridge`: sharp crests. */
  waves: { l: number; a: number; ridge?: true }[];
  /** Walls where a wave crosses a value: `width` is the share of the wave they take. */
  cliffs?: { l: number; height: number; from: number; width: number; seed: number }[];
  bowls?: { D: number; share: number }[];
  /** Mean height added. */ base?: number;
  sea?: number;
  matter?: (d: V3, h: number, w: MadeRelief) => Matter;
}
const DEPTH = 0.2, RIM = 0.04;
/** A bowl over its width: x is the distance in radii, height in widths. */
const bowl = (x: number) => x < 1 ? (DEPTH + RIM) * x * x - DEPTH : x < 2 ? RIM * (1 - step(x - 1)) : 0;

export class MadeRelief implements Relief {
  readonly most: number; readonly least: number; readonly radiusM: number; readonly block = 1;
  constructor(readonly w: Made) {
    this.radiusM = w.radiusM;
    const up = w.waves.reduce((s, x) => s + x.a, 0), walls = (w.cliffs ?? []).reduce((s, x) => s + x.height, 0), bowls = (w.bowls ?? []).reduce((s, x) => s + x.D, 0);
    this.most = (w.base ?? 0) + up + walls + 8 * RIM * bowls; this.least = (w.base ?? 0) - up - 8 * DEPTH * bowls;
  }
  /** The height at a place, or no less than any height within `reach` of it. */
  private sum(d: V3, reach: number): number {
    const { w } = this, x = d[0] * w.radiusM, y = d[1] * w.radiusM, z = d[2] * w.radiusM;
    let h = w.base ?? 0;
    w.waves.forEach(({ l, a, ridge }, k) => {
      const more = STEEP * reach / l;
      if (more >= 2) { h += a; return; }
      const v = values(x / l, y / l, z / l, w.seed + 101 * k);
      if (!ridge) { h += a * Math.min(v + more, 1); return; }
      const r = Math.max(Math.abs(v) - more, 0); h += a * (1 - 2 * r);
    });
    for (const c of w.cliffs ?? []) { const v = values(x / c.l, y / c.l, z / c.l, c.seed) + 0.25 * values(4 * x / c.l, 4 * y / c.l, 4 * z / c.l, c.seed + 1) + 2 * STEEP * reach / c.l; h += c.height * step((v - c.from) / c.width); }
    for (const b of w.bowls ?? []) h += this.bowls(x, y, z, b.D, b.share, reach);
    return h;
  }
  private bowls(x: number, y: number, z: number, D: number, share: number, reach: number): number {
    if (reach > D / 4) return 8 * RIM * D;
    const S = 2.5 * D, R = this.w.radiusM, i = Math.floor(x / S), j = Math.floor(y / S), k = Math.floor(z / S);
    let h = 0;
    for (let c = 0; c < 27; c++) {
      const a = i + c % 3 - 1, b = j + Math.floor(c / 3) % 3 - 1, e = k + Math.floor(c / 9) - 1, ma = (a + 0.5) * S, mb = (b + 0.5) * S, me = (e + 0.5) * S, ml = Math.sqrt(ma * ma + mb * mb + me * me);
      // Its middle lies no more than 0.35 S from the cell's: far from the sphere, or beside this place, it has nothing here.
      if (ml > R + 1.35 * S || ml < R - 1.35 * S) continue;
      const na = x - ma * R / ml, nb = y - mb * R / ml, ne = z - me * R / ml, far = D + reach + 0.36 * S * Math.max(1, R / ml); if (na * na + nb * nb + ne * ne > far * far) continue;
      const q = hash4(a, b, e, this.w.seed + Math.round(D));
      if ((q & 1023) / 1023 > share) continue;
      const p: V3 = [(a + 0.3 + 0.4 * ((q >>> 10) & 127) / 127) * S, (b + 0.3 + 0.4 * ((q >>> 17) & 127) / 127) * S, (e + 0.3 + 0.4 * (q >>> 25) / 127) * S], l = len(p);
      if (Math.abs(l - R) > S) continue;
      const u = x - p[0] * R / l, v = y - p[1] * R / l, t = z - p[2] * R / l, r = Math.sqrt(u * u + v * v + t * t) / (D / 2);
      if (r - 2 * reach / D < 2) h += Math.min(D * bowl(r) + (reach > 0 ? 4 * (DEPTH + RIM) * reach : 0), D * RIM);
    }
    return h;
  }
  at(d: V3): number { return this.sum(d, 0); }
  /** 2 % more for the straight lines between nodes, which never pass over their ends. A cell's width more, since the ends lie outside the reach. */
  top(d: V3, reach: number): number { return this.sum(d, reach + 1.5); }
  heights(face: number, level: number, x0: number, y0: number, n: number): Float64Array {
    const h = new Float64Array((n + 1) * (n + 1));
    for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) h[y * (n + 1) + x] = this.sum(direction(face, nodeAt(level, x0 + x), nodeAt(level, y0 + y)), 0);
    return h;
  }
  matter(d: V3, h: number): Matter { return this.w.matter?.(d, h, this) ?? { what: 'rock', hold: 0.9, slide: 0.6 }; }
  water(d: V3): number | undefined { void d; return this.w.sea; }
}

/** East and north at a place, away from the poles. */
export const compass = (d: V3): [east: V3, north: V3] => { const e = unit(cross([0, 0, 1], d)); return [e, cross(d, e)]; };

const u = (h: number, k: number) => (Math.imul(h ^ (k * 0x9e3779b1), 0x2c1b3c6d) >>> 8 & 0xffff) / 65535;
export interface Tree { foot: V3; up: V3; high: number; r: number; seed: number; shapes: Shape[] }
/** A wood: at most one tree in each cell of some 5 m, thinned by a wave; trunk and large branches are solid. */
export class Wood implements Strewn {
  readonly cellM = 5; readonly tall = 34; readonly wide = 9;
  constructor(private readonly g: Ground, private readonly seed: number, private readonly share: number, private readonly ok: (d: V3, h: number) => boolean = () => true) {}
  tree(face: number, n: number, i: number, j: number): Tree | undefined {
    const q = hash4(i, j, face, this.seed), d = direction(face, 2 * (i + 0.15 + 0.7 * u(q, 1)) / n - 1, 2 * (j + 0.15 + 0.7 * u(q, 2)) / n - 1), R = this.g.relief.radiusM;
    if (u(q, 3) > this.share + 0.35 * values(d[0] * R / 70, d[1] * R / 70, d[2] * R / 70, this.seed)) return undefined;
    const h = this.g.height(d);
    if (!this.ok(d, h) || dot(this.g.faces(d), d) < 0.8) return undefined;
    const foot = mul(d, R + h - 0.3), side = upright(d), high = 13 + 15 * u(q, 4), r = 0.13 + 0.013 * high * (0.7 + 0.6 * u(q, 5)), lean = 0.06 * (u(q, 6) - 0.5);
    const up = unit(add(d, add(mul(side[0], lean), mul(side[1], 0.06 * (u(q, 7) - 0.5))))), top = along(foot, up, high), shapes: Shape[] = [{ form: 'cone', what: 'trunk', a: foot, b: top, ra: r, rb: 0.05 }, { form: 'cone', what: 'trunk', a: foot, b: along(foot, up, 1.1), ra: r * 1.5, rb: r * 0.9 }];
    for (let k = 0, m = 4 + Math.floor(5 * u(q, 8)); k < m; k++) {
      const t = 0.3 + 0.55 * (k + u(q, 20 + k)) / m, a = 2.4 * k + 6 * u(q, 9), c = Math.cos(a), s = Math.sin(a), L = (0.12 + 0.16 * u(q, 40 + k)) * high * (1.15 - t), b = r * (1 - t) * 0.5 + 0.03;
      const to = unit(add(add(mul(side[0], c), mul(side[1], s)), mul(up, 0.45 + 0.4 * u(q, 60 + k)))), from = along(foot, up, t * high);
      shapes.push({ form: 'cone', what: 'branch', a: from, b: along(from, to, L), ra: b, rb: 0.03 });
    }
    return { foot, up, high, r, seed: q, shapes };
  }
  in(face: number, n: number, i: number, j: number): readonly Shape[] { return this.tree(face, n, i, j)?.shapes ?? []; }
  /** Those within `reach` m, for drawing. */
  private readonly kept = new Map<number, Tree | undefined>();
  near(d: V3, reach: number): Tree[] { const list: Tree[] = []; around(this.g, this.cellM, d, reach, (f, n, i, j) => { const k = (f * n + j) * n + i; if (!this.kept.has(k)) this.kept.set(k, this.tree(f, n, i, j)); const t = this.kept.get(k); if (t) list.push(t); }); return list; }
}
function around(g: Ground, cellM: number, d: V3, reach: number, each: (face: number, n: number, i: number, j: number) => void) {
  const R = g.relief.radiusM; let n = 1; while (Math.PI / 2 * R / (2 * n) >= cellM) n *= 2;
  const { face, u: x, v: y } = faceOf(d), k = Math.ceil(reach / (2 * R / n) * 3), a = Math.floor((x + 1) / 2 * n), b = Math.floor((y + 1) / 2 * n);
  for (let j = b - k; j <= b + k; j++) for (let i = a - k; i <= a + k; i++) if (i >= 0 && j >= 0 && i < n && j < n && len(sub(direction(face, 2 * (i + 0.5) / n - 1, 2 * (j + 0.5) / n - 1), d)) * R < reach) each(face, n, i, j);
}
/** Boulders, half sunk, few large and many small. */
export class Stones implements Strewn {
  readonly cellM: number; readonly tall: number; readonly wide: number;
  constructor(private readonly g: Ground, private readonly seed: number, private readonly share: number, private readonly big: number, private readonly ok: (d: V3, h: number) => boolean = () => true) { this.cellM = 5 * big; this.tall = 1.2 * big; this.wide = 1.7 * big; }
  private readonly kept = new Map<number, readonly Shape[]>();
  near(d: V3, reach: number): Shape[] { const list: Shape[] = []; around(this.g, this.cellM, d, reach, (f, n, i, j) => { const k = (f * n + j) * n + i; let q = this.kept.get(k); if (!q) this.kept.set(k, q = this.in(f, n, i, j)); list.push(...q); }); return list; }
  in(face: number, n: number, i: number, j: number): readonly Shape[] {
    const q = hash4(i, j, face, this.seed);
    if (u(q, 3) > this.share) return [];
    const d = direction(face, 2 * (i + u(q, 1)) / n - 1, 2 * (j + u(q, 2)) / n - 1), h = this.g.height(d);
    if (!this.ok(d, h)) return [];
    const s = this.big * (0.22 + 0.78 * u(q, 4) ** 3), half: V3 = [s * (0.7 + 0.5 * u(q, 5)), s * (0.7 + 0.5 * u(q, 6)), s * (0.5 + 0.35 * u(q, 7))], f = this.g.faces(d), t = 6 * u(q, 8), m = upright(f);
    return [{ form: 'egg', what: 'boulder', c: along(mul(d, this.g.relief.radiusM + h), f, 0.25 * half[2]), turn: upright(f, add(mul(m[0], Math.cos(t)), mul(m[1], Math.sin(t)))), half }];
  }
}
/** Houses in rows about a square, walls with a door, a flat floor and a roof. */
export function town(g: Ground, mid: V3, rows: number, seed: number): Group[] {
  const list: Group[] = [], [E, N] = compass(mid), R = g.relief.radiusM;
  for (let j = 0; j < rows; j++) for (let i = 0; i < rows; i++) {
    const q = hash4(i, j, 7, seed); if (i === rows >> 1 && j === rows >> 1 || u(q, 9) < 0.12) continue;
    const d = unit(add(mul(mid, R), add(mul(E, (i - (rows - 1) / 2) * 17), mul(N, (j - (rows - 1) / 2) * 15)))), w = 3.4 + 1.6 * u(q, 1), l = 3 + 1.4 * u(q, 2), high = 3 + 2.2 * u(q, 3), turn = upright(d, along(E, N, 0.3 * (u(q, 4) - 0.5)));
    const corners = [[-w, -l], [w, -l], [-w, l], [w, l], [0, 0]].map(([a, b]) => g.height(unit(add(mul(d, R), add(mul(turn[0], a!), mul(turn[1], b!)))))), lo = Math.min(...corners), hi = Math.max(...corners) + 0.15, c = mul(d, R);
    const put = (x: number, y: number, z0: number, z1: number, hx: number, hy: number, what: string): Shape => ({ form: 'box', what, c: add(along(c, turn[2], (z0 + z1) / 2), add(mul(turn[0], x), mul(turn[1], y))), turn, half: [hx, hy, (z1 - z0) / 2] });
    const T = 0.18, door = 0.62, shapes: Shape[] = [put(0, 0, lo - 1, hi, w, l, 'floor'), put(-w + T, 0, hi, hi + high, T, l, 'wall'), put(w - T, 0, hi, hi + high, T, l, 'wall'), put(0, l - T, hi, hi + high, w, T, 'wall'),
      put(-(w + door) / 2, -l + T, hi, hi + high, (w - door) / 2, T, 'wall'), put((w + door) / 2, -l + T, hi, hi + high, (w - door) / 2, T, 'wall'), put(0, -l + T, hi + 2.15, hi + high, door, T, 'wall')];
    const pitch = 0.62, a = w / 2 + 0.35, rise = a * pitch, half = a * Math.sqrt(1 + pitch * pitch);
    for (const s of [-1, 1]) { const x = unit(add(mul(turn[0], s), mul(turn[2], -pitch))), z = unit(add(mul(turn[0], s * pitch), turn[2])); shapes.push({ form: 'box', what: 'roof', c: add(along(c, turn[2], hi + high + rise - 0.1), mul(turn[0], s * a)), turn: [x, cross(z, x), z], half: [half, l + 0.4, 0.1] }); }
    list.push(group(`house ${i} ${j}`, shapes));
  }
  return list;
}

export const roll = (seed: number, l: number, a: number, n: number, drop = 0.45) => Array.from({ length: n }, (_, k) => ({ l: l / 2 ** k, a: a * drop ** k, seed }));
const ground = (m: Made) => { const relief = new MadeRelief(m); return { relief, g: new Ground(relief) }; };
/** Two billion billion things to name, few to need: the worlds of the tests and clips. `mass`: gravity at the surface, m s-2. */
export const EARTH_R = 6.371e6;
export function planet(seed = 3): Contents { return { relief: ground({ seed, radiusM: 3.3895e6, waves: [{ l: 9e5, a: 2600 }, { l: 2.1e5, a: 1500, ridge: true }, { l: 4e4, a: 520, ridge: true }, ...roll(seed, 9000, 160, 11)], bowls: [{ D: 3000, share: 0.2 }, { D: 700, share: 0.3 }, { D: 120, share: 0.3 }, { D: 25, share: 0.3 }] }).relief }; }
export function moon(seed = 5, radiusM = 1.7374e6): Contents { const { relief, g } = ground({ seed, radiusM, waves: [{ l: 4e5, a: 1300 }, ...roll(seed, 2000, 22, 9, 0.42)], bowls: [{ D: 1600, share: 0.3 }, { D: 400, share: 0.35 }, { D: 90, share: 0.4 }, { D: 22, share: 0.4 }, { D: 7, share: 0.4 }] }); return { relief, strewn: [new Stones(g, seed + 9, 0.35, 1.6)] }; }
export function forest(seed = 8): Contents { const { relief, g } = ground({ seed, radiusM: EARTH_R, base: 60, sea: 0, waves: [{ l: 1.2e6, a: 40 }, ...roll(seed, 420, 11, 7, 0.42)] }); return { relief, strewn: [new Wood(g, seed + 1, 0.62), new Stones(g, seed + 2, 0.25, 1.1)] }; }
export function village(seed = 9, mid: V3 = unit([0.4, 0.55, 0.5])): Contents { const { relief, g } = ground({ seed, radiusM: EARTH_R, base: 60, waves: [{ l: 1.2e6, a: 40 }, ...roll(seed, 700, 9, 7, 0.4)] }); return { relief, groups: town(g, mid, 9, seed) }; }
export { dot, len, sub };
