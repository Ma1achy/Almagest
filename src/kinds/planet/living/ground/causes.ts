import type { Cause } from '../../../../makers/flora/sites/causes/cause';
import { stream } from '../../../../core/stream/index';
import { inFrame, standing } from '../../../../engine/level/stand';
import { CELLS, direction, nodeAt, texelM } from '../../../../core/math/cube';
import { add, clamp, dot, noise, sat, scale, smooth, unit } from '../../../../makers/land/noise';
import type { Vector3 } from '../../../../core/light/sunlight';
import { CLIMATE_SIDE, daylight, readAt } from '../../../../engine/worlds/living/globe';
import { DEEP_M, growing, livingPlaces, type Living, type LivingSheet } from './relief';
import { atOnce } from '../../../../makers/galaxy/slices';

const TEXEL_M = 8, ROUND = 12, BANK_M = 30;
export const causeLevel = (radiusM: number): number => Math.max(0, Math.round(Math.log2(texelM(radiusM, 0) / TEXEL_M)));

export const wetOf = (C: number, mm: number): number => 0.9 * Math.tanh(mm / (Math.max(C, -8) + 10) / 60 / 0.9);
// source: ESTIMATE, Earth continentality (40 K inland, 12 K coast at 50 deg); K
export function swingAt(w: Living, d: Vector3): number {
  const p = w.planet, even = clamp((p.pressure / 101325) ** 0.5, 0.3, 6);
  return p.still ? 0 : 66 * Math.abs(d[2]) ** 1.3 * sat(p.tilt / 0.41) * (0.24 + 0.56 * sat(readAt(w.globe.inland, CLIMATE_SIDE, d))) / (0.35 + 0.65 * even);
}
/** Years between fires, from what dries out after it has grown: a few in warm grass, a hundred in cold woods; 0: too wet or too bare to burn. */
export function fireOf(C: number, wet: number): number {
  const fuel = smooth(0.08, 0.2, wet) * smooth(0.62, 0.4, wet), years = 3.5 * Math.exp(clamp((22 - C) * 0.16, -0.5, 4)) / Math.max(fuel, 1e-3);
  return years > 160 ? 0 : years;
}

const FIELDS = ['h', 'gx', 'gy', 'T', 'wet', 'soil', 'whole', 'snow', 'rock', 'swing', 'bank', 'salt', 'age',   'warmth', 'water', 'years', 'floraA', 'floraB', 'floraC',   'grass'] as const, MANY = FIELDS.length;
type Field = (typeof FIELDS)[number];
const SIDE = CELLS + 1, F = Object.fromEntries(FIELDS.map((f, i) => [f, i])) as Record<Field, number>;
type Tile = Float32Array;
/** At a place: metres over the zero, the rise east and north on the lattice's axes, warmth in C, and so on. */
export interface Here extends Readonly<Record<Field, number>> { readonly x: number; readonly y: number }
export type Steps = (h: Readonly<Record<'T' | 'wet' | 'swing' | 'age', number>>, d: Vector3, x: number, y: number, out: [number, number, number, number, number, number]) => void;

export class Causes {
  readonly level: number; readonly seed: number;
  private readonly tiles = new Map<string, Tile>(); private readonly sides: readonly number[]; private last?: [number, number, number, Tile]; private here?: Here; private on = 0;
  constructor(readonly living: Living, private readonly steps: Steps) {
    this.level = causeLevel(living.radiusM); this.seed = living.planet.seed;
    this.sides = [0, 1, 2, 3, 4, 5].map(f => Math.sign(dot(axesAt(direction(f, 0.1, 0.2), f).y, sideways(direction(f, 0.1, 0.2), f))) || 1);
  }
  /** Metres along the ground from the middle of the face, and back. */
  onFace(face: number, u: number, v: number): [number, number] { const R = this.living.radiusM; return [R * Math.atan(u), this.sides[face]! * R * Math.atan(v)]; }
  uv(face: number, x: number, y: number): [number, number] { const R = this.living.radiusM; return [Math.tan(x / R), Math.tan(this.sides[face]! * y / R)]; }
  dir(face: number, x: number, y: number): Vector3 { return direction(face, ...this.uv(face, x, y)); }
  heading(face: number, d: Vector3): number { return axesAt(d, face).heading; }
  crowds(face: number, x: number, y: number): number { const [u, v] = this.uv(face, x, y); return (1 + u * u) * (1 + v * v) / (1 + u * u + v * v) ** 1.5; }

  at(face: number, x: number, y: number): Here {
    const had = this.here; if (had && had.x === x && had.y === y && this.on === face) return had;
    this.on = face; return this.here = this.read(face, x, y);
  }
  forWood(face: number, x: number, y: number, takes: (warmth: number, water: number, years: number) => boolean): Here | null {
    const h = this.read(face, x, y, takes);
    if (h) { this.on = face; this.here = h; }
    return h;
  }
  private read(face: number, x: number, y: number): Here;
  private read(face: number, x: number, y: number, takes: (warmth: number, water: number, years: number) => boolean): Here | null;
  private read(face: number, x: number, y: number, takes?: (warmth: number, water: number, years: number) => boolean): Here | null {
    const [u, v] = this.uv(face, x, y), n = CELLS / 2 * 2 ** this.level, X = (u + 1) * n, Y = (v + 1) * n, i = Math.floor(X / CELLS), j = Math.floor(Y / CELLS), t = this.tile(face, i, j);
    const fx = X - i * CELLS, fy = Y - j * CELLS, a = Math.min(CELLS - 1, Math.floor(fx)), b = Math.min(CELLS - 1, Math.floor(fy)), p = fx - a, q = fy - b, o = b * SIDE + a, A = o * MANY, B = A + SIDE * MANY, w0 = (1 - p) * (1 - q), w1 = p * (1 - q), w2 = (1 - p) * q, w3 = p * q, r = (k: number) => t[A + k]! * w0 + t[A + MANY + k]! * w1 + t[B + k]! * w2 + t[B + MANY + k]! * w3;
    const warmth = r(13), water = r(14), years = r(15);
    if (takes && !takes(warmth, water, years)) return null;
    return { x, y, h: r(0), gx: r(1), gy: r(2), T: r(3), wet: r(4), soil: r(5), whole: r(6), snow: r(7), rock: r(8), swing: r(9), bank: r(10), salt: r(11), age: r(12), warmth, water, years, floraA: r(16), floraB: r(17), floraC: r(18), grass: r(19) };
  }
  span(face: number, x0: number, y0: number, x1: number, y1: number, fields: readonly Field[]): { low: number[]; high: number[] } {
    const [u0, v0] = this.uv(face, x0, y0), [u1, v1] = this.uv(face, x1, y1), n = CELLS / 2 * 2 ** this.level, low = fields.map(() => Infinity), high = fields.map(() => -Infinity);
    const from = (a: number, b: number) => Math.floor((Math.min(a, b) + 1) * n), to = (a: number, b: number) => Math.floor((Math.max(a, b) + 1) * n) + 1;
    for (let Y = from(v0, v1); Y <= to(v0, v1); Y++) for (let X = from(u0, u1); X <= to(u0, u1); X++) {
      const i = Math.floor(X / CELLS), j = Math.floor(Y / CELLS), t = this.tile(face, i, j), o = ((Y - j * CELLS) * SIDE + X - i * CELLS) * MANY;
      fields.forEach((f, k) => { const v = t[o + F[f]]!; if (v < low[k]!) low[k] = v; if (v > high[k]!) high[k] = v; });
    }
    return { low, high };
  }
  private tile(face: number, i: number, j: number): Tile {
    if (this.last && this.last[0] === face && this.last[1] === i && this.last[2] === j) return this.last[3];
    const k = `${face},${i},${j}`; let t = this.tiles.get(k);
    if (t) { this.last = [face, i, j, t]; this.tiles.delete(k); this.tiles.set(k, t); return t; }
    return this.keep(face, i, j, atOnce(this.making(face, i, j)));
  }
  private keep(face: number, i: number, j: number, t: Tile): Tile {
    const k = `${face},${i},${j}`;
    this.tiles.delete(k); this.tiles.set(k, t); this.last = [face, i, j, t]; if (this.tiles.size > 24) this.tiles.delete(this.tiles.keys().next().value!);
    return t;
  }
  *ready(face: number, x0: number, y0: number, x1: number, y1: number): Generator<undefined, void> {
    const [u0, v0] = this.uv(face, x0, y0), [u1, v1] = this.uv(face, x1, y1), n = CELLS / 2 * 2 ** this.level, at = (u: number) => Math.floor((u + 1) * n / CELLS);
    for (let j = at(Math.min(v0, v1)); j <= at(Math.max(v0, v1)); j++) for (let i = at(Math.min(u0, u1)); i <= at(Math.max(u0, u1)); i++) {
      const had = this.tiles.get(`${face},${i},${j}`);
      this.keep(face, i, j, had ?? (yield* this.making(face, i, j)));
    }
  }
  private *making(face: number, i: number, j: number): Generator<undefined, Tile> {
    const w = this.living, R = w.radiusM, level = this.level, W = SIDE + 2 * ROUND, x0 = i * CELLS - ROUND, y0 = j * CELLS - ROUND, { sheet: s, fill, record } = livingPlaces(w, face, level, x0, y0, W, W);
    for (let o = 0; o < W * W; o++) { fill(o); if (o % W === W - 1) yield; }
    record();
    const t: Tile = new Float32Array(SIDE * SIDE * MANY), more: Parameters<Steps>[4] = [0, 0, 0, 0, 0, 0], texel = texelM(R, level), seed = stream(this.seed, 'land.felled') >>> 8;
    // source: Earth sea salt reference, 35 g/kg
    const salinity = w.planet.solution ? w.planet.solution.saltGKg / 35 : 1;
    const bank = banks(s, W, (x, y) => { const u = nodeAt(level, x0 + x), v = nodeAt(level, y0 + y), l = 1 + u * u + v * v; return [texel * Math.sqrt(1 + v * v) / l, texel * Math.sqrt(1 + u * u) / l]; });
    const h = (x: number, y: number) => s.h[y * W + x]!;
    yield;
    for (let b = 0; b < SIDE; b++, yield) for (let a = 0; a < SIDE; a++) {
      const X = a + ROUND, Y = b + ROUND, o = Y * W + X, k = (b * SIDE + a) * MANY, u = nodeAt(level, x0 + X), v = nodeAt(level, y0 + Y), d = direction(face, u, v), q = scale(d, R), P = (c: number, e: number) => scale(direction(face, nodeAt(level, x0 + X + c), nodeAt(level, y0 + Y + e)), R);
      const along = add(P(1, 0), scale(P(-1, 0), -1)), across = add(P(0, 1), scale(P(0, -1), -1)), la = Math.hypot(...along), lb = Math.hypot(...across), p1 = (h(X + 1, Y) - h(X - 1, Y)) / la, p2 = (h(X, Y + 1) - h(X, Y - 1)) / lb, c = dot(along, across) / (la * lb), rise = add(scale(along, (p1 - c * p2) / (la * (1 - c * c))), scale(across, (p2 - c * p1) / (lb * (1 - c * c))));
      const g = growing(w, d, s, o, rise, texel), ax = axesAt(d, face), near = 1 - bank.far[o]! / BANK_M, z = s.h[o]!, over = Math.max(0, z - bank.level[o]!), C = g.T - 273.15;
      const low = (h(X - 3, Y) + h(X + 3, Y) + h(X, Y - 3) + h(X, Y + 3)) / 4 - z, dry = wetOf(C, 1e3 * g.R);
      const soaks = near > 0 ? smooth(0, 0.6, near) * Math.exp(-over / 0.6) : 0, wide = dry + 0.22 * g.damp * (1 - dry), wet = wetter(sat(wide + 0.12 * clamp(low / 1.5, -1, 1) * smooth(0.05, 0.3, dry) - 0.1 * smooth(0.3, 0.9, g.tan)), soaks);
      t[k + F.h] = z; t[k + F.gx] = dot(rise, ax.x); t[k + F.gy] = dot(rise, ax.y); t[k + F.T] = C; t[k + F.wet] = wet; const day = daylight(w.planet, d); t[k + F.whole] = g.whole * day; t[k + F.snow] = g.snow; t[k + F.grass] = z < 0 ? 0 : Math.max(g.grass, 0.9 * smooth(0.04, 0.3, dry) * smooth(1, 8, C + 0.32 * swingAt(w, d)) * smooth(1.15, 0.55, g.tan) * (1 - g.snow) * day); t[k + F.rock] = g.rock; t[k + F.swing] = swingAt(w, d);
      t[k + F.soil] = sat((0.3 + 0.65 * smooth(0.02, 0.4, dry) * smooth(-14, 4, C + 0.32 * t[k + F.swing]!)) * smooth(1.05, 0.4, g.tan) + 0.3 * g.damp) * (z < 6 ? smooth(1.5, 6, z + (bank.sea[o] ? 0 : 6)) : 1);
      t[k + F.bank] = bank.inside[o] ? -5 - 40 * smooth(1.1, 1.6, bank.inside[o]!) : bank.far[o]!; t[k + F.salt] = bank.sea[o] ? sat(salinity * smooth(0, 0.7, near) * Math.exp(-over / 1.5)) : 0;
      const burn = fireOf(C, dry), mean = burn > 12 ? Math.min(burn * 1.5, 170) : 170, luck = 0.5 + 0.5 * Math.tanh(1.2 * noise(q[0] / 760, q[1] / 760, q[2] / 760, seed) + 0.3 * noise(q[0] / 240 + 70, q[1] / 240, q[2] / 240, seed));
      const age = t[k + F.age] = Math.max(4, -mean * Math.log(1 - 0.97 * luck)), [px, py] = this.onFace(face, u, v);
      this.steps({ T: C, wet: wetter(sat(wide), soaks), swing: t[k + F.swing]!, age }, d, px, py, more); t.set(more, k + F.warmth);
    }
    return t;
  }
}
const wetter = (wet: number, soaks: number) => wet + (1 - wet) * soaks;
const sideways = (d: Vector3, face: number): Vector3 => { const a = face >> 1, e: Vector3 = [0, 0, 0]; e[(a + 2) % 3] = 1; return unit(add(e, scale(d, -dot(e, d)))); };
function axesAt(d: Vector3, face: number): { x: Vector3; y: Vector3; heading: number } {
  const e: Vector3 = [0, 0, 0]; e[((face >> 1) + 1) % 3] = 1;
  const x = unit(add(e, scale(d, -dot(e, d)))), t = standing(d, 0), heading = Math.atan2(dot(x, [...inFrame(t, [0, 1, 0])] as Vector3), dot(x, [...inFrame(t, [1, 0, 0])] as Vector3));
  return { x, y: [...inFrame(standing(d, heading), [0, 1, 0])] as Vector3, heading };
}
/** How far each node is from water, m, to BANK_M; that water's level, and whether it is the sea; of nodes in water, its depth, m. By steps over the lattice there and back. */
function banks(s: LivingSheet, W: number, step: (x: number, y: number) => [number, number]) {
  const n = W * W, far = new Float32Array(n).fill(BANK_M), level = new Float32Array(n).fill(-1e4), sea = new Uint8Array(n), inside = new Float32Array(n);
  for (let o = 0; o < n; o++) { const z = s.h[o]!, v = s.water[o]!, deep = z < 0 ? -z : v > 0.25 ? Math.max(0.05, DEEP_M * Math.max(0, 2 * v - 1) ** 2) : 0; if (deep > 0) { far[o] = 0; inside[o] = deep; level[o] = Math.max(z, 0); sea[o] = Number(z < 0); } }
  const pass = (from: number, to: number, by: number) => { for (let y = from; y !== to; y += by) for (let x = from; x !== to; x += by) { const o = y * W + x, [a, b] = step(x, y); for (const [p, q, m] of [[by, 0, a], [0, by, b], [by, by, Math.hypot(a, b)], [-by, by, Math.hypot(a, b)]] as const) { const X = x - p, Y = y - q; if (X < 0 || Y < 0 || X >= W || Y >= W) continue; const e = Y * W + X, r = far[e]! + m; if (r < far[o]!) { far[o] = r; level[o] = level[e]!; sea[o] = sea[e]!; } } } };
  pass(0, W, 1); pass(W - 1, -1, -1);
  return { far, level, sea, inside };
}
export const causeOf = (h: Here, wind = 3): Cause => { const fire = fireOf(h.T, h.wet); return { T: h.T, swing: h.swing, wet: h.wet, soil: h.soil, age: h.age, wind, ...fire && { fire }, graze: 0.25, ...h.salt > 0.05 && { salt: h.salt } }; };
