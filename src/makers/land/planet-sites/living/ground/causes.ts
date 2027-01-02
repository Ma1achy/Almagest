import { deepTile } from './deep';
import { steep } from '../../land/ground/tangent';
import { atan, atan2, exp, hypot, log, positivePower, tan, tanh, two } from '../../../../../core/math/det';
import { BoundedMap } from '../../../../../core/memory/cache';
import { tape } from '../../../../../core/tape/writer';
import { BANK_M, neighbourhood } from './neighbourhood';
import type { Cause } from '../../../../life/flora/sites/causes/cause';
import { stream } from '../../../../../core/stream/index';
import { reliefOf } from '../../land/ground/relief';
import { inFrame, standing } from '../../../../../core/physics/frames/stand';
import { CELLS, direction, nodeAt, texelM } from '../../../../../core/math/geometry/cube';
import { add, clamp, dot, hash4, noise, sat, scale, smooth, unit } from '../../../terrain/noise';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { CLIMATE_SIDE, daylight, readAt } from '../globe';
import { DEEP_M, livingPlaces, type Living, type LivingSheet } from './relief';
import { growing, takes } from './growing';
import { causeLevel } from './slope-warmth';
import { atOnce } from '../../../../cosmos/galaxy/slices';

export const wetOf = (C: number, mm: number): number => 0.9 * tanh(mm / (Math.max(C, -8) + 10) / 60 / 0.9);
// source: ESTIMATE, Earth continentality (40 K inland, 12 K coast at 50 deg); K
export function swingAt(w: Living, d: Vector3): number {
  const p = w.planet, even = clamp(Math.sqrt(p.pressure / 101325), 0.3, 6);
  return p.still ? 0 : 66 * positivePower(Math.abs(d[2]), 1.3) * sat(p.tilt / 0.41) * (0.24 + 0.56 * sat(readAt(w.globe.inland, CLIMATE_SIDE, d))) / (0.35 + 0.65 * even);
}
export function fireOf(C: number, wet: number): number {
  const fuel = smooth(0.08, 0.2, wet) * smooth(0.62, 0.4, wet), years = 3.5 * exp(clamp((22 - C) * 0.16, -0.5, 4)) / Math.max(fuel, 1e-3);
  return years > 160 ? 0 : years;
}

const FIELDS = ['h', 'gx', 'gy', 'T', 'wet', 'soil', 'whole', 'snow', 'rock', 'swing', 'bank', 'salt', 'age',   'warmth', 'water', 'years', 'floraA', 'floraB', 'floraC',   'grass'] as const, MANY = FIELDS.length;
type Field = (typeof FIELDS)[number];
const F = Object.fromEntries(FIELDS.map((f, i) => [f, i])) as Record<Field, number>;
// source: Almagest placement profiling, nearby stands need only part of a relief tile.
const BLOCK = 8;
const BLOCKS_PER_SIDE = CELLS / BLOCK;
// source: Node stand profile, tens of thousands of candidate positions overlap between stands.
const RECENT_SAMPLES = 16384;
export interface Here extends Readonly<Record<Field, number>> { readonly x: number; readonly y: number }
export type Steps = (h: Readonly<Record<'T' | 'wet' | 'swing' | 'age', number>>, d: Vector3, x: number, y: number, out: [number, number, number, number, number, number]) => void;

export class Causes {
  readonly level: number; readonly seed: number;
  private readonly blocks = new BoundedMap<string, Float32Array>(24 * BLOCKS_PER_SIDE * BLOCKS_PER_SIDE);
  private get side() { return tape ? CELLS : BLOCK; }
  private readonly sides: readonly number[];
  private readonly spots = new BoundedMap<string, { X: number; Y: number; values: Float32Array }>(24);
  private readonly samples: { face: number; value: Here }[] = [];
  private last?: { face: number; x: number; y: number; side: number; values: Float32Array };
  private here?: Here; private on = 0;
  constructor(readonly living: Living, private readonly steps: Steps) {
    this.level = causeLevel(living.radiusM); this.seed = living.planet.seed;
    this.sides = [0, 1, 2, 3, 4, 5].map(f => Math.sign(dot(axesAt(direction(f, 0.1, 0.2), f).y, sideways(direction(f, 0.1, 0.2), f))) || 1);
  }
  onFace(face: number, u: number, v: number): [number, number] { const R = this.living.radiusM; return [R * atan(u), this.sides[face]! * R * atan(v)]; }
  uv(face: number, x: number, y: number): [number, number] { const R = this.living.radiusM; return [tan(x / R), tan(this.sides[face]! * y / R)]; }
  dir(face: number, x: number, y: number): Vector3 { return direction(face, ...this.uv(face, x, y)); }
  heading(face: number, d: Vector3): number { return axesAt(d, face).heading; }
  crowds(face: number, x: number, y: number): number { const [u, v] = this.uv(face, x, y), s2 = 1 + u * u + v * v; return (1 + u * u) * (1 + v * v) / (s2 * Math.sqrt(s2)); }

  at(face: number, x: number, y: number): Here {
    const had = this.here; if (had && had.x === x && had.y === y && this.on === face) return had;
    this.on = face; return this.here = this.read(face, x, y);
  }
  forWood(face: number, x: number, y: number): Here;
  forWood(face: number, x: number, y: number, takes: (warmth: number, water: number, years: number) => boolean): Here | null;
  forWood(face: number, x: number, y: number, takes?: (warmth: number, water: number, years: number) => boolean): Here | null {
    const h = this.sample(face, x, y, takes);
    if (h) { this.on = face; this.here = h; }
    return h;
  }
  private sample(face: number, x: number, y: number, takes?: (warmth: number, water: number, years: number) => boolean): Here | null {
    const last = this.here;
    if (last?.x === x && last.y === y && this.on === face) return takes && !takes(last.warmth, last.water, last.years) ? null : last;
    if (tape) return this.read(face, x, y, takes);
    const slot = hash4(Math.floor(x * 8), Math.floor(y * 8), face, 0) & (RECENT_SAMPLES - 1);
    const had = this.samples[slot];
    if (had?.face === face && had.value.x === x && had.value.y === y) {
      const h = had.value;
      return takes && !takes(h.warmth, h.water, h.years) ? null : h;
    }
    const h = this.read(face, x, y, takes);
    if (h) this.samples[slot] = { face, value: h };
    return h;
  }
  private read(face: number, x: number, y: number): Here;
  private read(face: number, x: number, y: number, takes: ((warmth: number, water: number, years: number) => boolean) | undefined): Here | null;
  private read(face: number, x: number, y: number, takes?: (warmth: number, water: number, years: number) => boolean): Here | null {
    const [u, v] = this.uv(face, x, y), n = CELLS / 2 * two(this.level), X = (u + 1) * n, Y = (v + 1) * n, i = Math.floor(X / CELLS), j = Math.floor(Y / CELLS);
    const fx = X - i * CELLS, fy = Y - j * CELLS, a = Math.min(CELLS - 1, Math.floor(fx)), b = Math.min(CELLS - 1, Math.floor(fy)), p = fx - a, q = fy - b;
    const { t, A, row } = this.corners(face, i * CELLS + a, j * CELLS + b), B = A + row;
    const w0 = (1 - p) * (1 - q), w1 = p * (1 - q), w2 = (1 - p) * q, w3 = p * q, r = (k: number) => t[A + k]! * w0 + t[A + MANY + k]! * w1 + t[B + k]! * w2 + t[B + MANY + k]! * w3;
    const warmth = r(13), water = r(14), years = r(15);
    if (takes && !takes(warmth, water, years)) return null;
    return { x, y, h: r(0), gx: r(1), gy: r(2), T: r(3), wet: r(4), soil: r(5), whole: r(6), snow: r(7), rock: r(8), swing: r(9), bank: r(10), salt: r(11), age: r(12), warmth, water, years, floraA: r(16), floraB: r(17), floraC: r(18), grass: r(19) };
  }
  span(face: number, x0: number, y0: number, x1: number, y1: number, fields: readonly Field[]): { low: number[]; high: number[] } {
    const [u0, v0] = this.uv(face, x0, y0), [u1, v1] = this.uv(face, x1, y1), n = CELLS / 2 * two(this.level), low = fields.map(() => Infinity), high = fields.map(() => -Infinity);
    const from = (a: number, b: number) => Math.floor((Math.min(a, b) + 1) * n), to = (a: number, b: number) => Math.floor((Math.max(a, b) + 1) * n) + 1;
    for (let Y = from(v0, v1); Y <= to(v0, v1); Y++) for (let X = from(u0, u1); X <= to(u0, u1); X++) {
      const side = this.side, t = this.block(face, X, Y);
      const o = ((Y - Math.floor(Y / side) * side) * (side + 1) + X - Math.floor(X / side) * side) * MANY;
      fields.forEach((f, k) => { const v = t[o + F[f]]!; if (v < low[k]!) low[k] = v; if (v > high[k]!) high[k] = v; });
    }
    return { low, high };
  }
  // source: OURS, a place that is asked alone takes its own four corners; the second place in a block takes the whole block
  private corners(face: number, X: number, Y: number): { t: Float32Array; A: number; row: number } {
    const side = this.side, x = Math.floor(X / side) * side, y = Math.floor(Y / side) * side, { last } = this;
    const held = last?.face === face && last.x === x && last.y === y && last.side === side;
    if (!held && !tape) {
      const key = `${face},${x},${y},${side}`, spot = this.blocks.has(key) ? undefined : this.spots.get(key);
      if (spot?.X === X && spot.Y === Y) return { t: spot.values, A: 0, row: 2 * MANY };
      if (!spot && !this.blocks.has(key)) {
        const values = atOnce(this.making(face, X, Y, 1));
        this.spots.set(key, { X, Y, values });
        return { t: values, A: 0, row: 2 * MANY };
      }
    }
    return { t: this.block(face, X, Y), A: ((Y - y) * (side + 1) + X - x) * MANY, row: (side + 1) * MANY };
  }
  private block(face: number, X: number, Y: number): Float32Array {
    const side = this.side, x = Math.floor(X / side) * side, y = Math.floor(Y / side) * side;
    const last = this.last;
    if (last && last.face === face && last.x === x && last.y === y && last.side === side) return last.values;
    const values = this.blocks.getOrMake(`${face},${x},${y},${side}`, () => atOnce(this.making(face, x, y)));
    this.last = { face, x, y, side, values };
    return values;
  }
  private readonly submerged = new BoundedMap<string, boolean>(CELLS);
  private *tilesIn(face: number, x0: number, y0: number, x1: number, y1: number) {
    const [u0, v0] = this.uv(face, x0, y0), [u1, v1] = this.uv(face, x1, y1), n = CELLS / 2 * two(this.level), at = (u: number) => Math.floor((u + 1) * n / CELLS);
    for (let j = at(Math.min(v0, v1)); j <= at(Math.max(v0, v1)); j++) for (let i = at(Math.min(u0, u1)); i <= at(Math.max(u0, u1)); i++) {
      yield { i, j, key: `${face},${i},${j}` };
    }
  }
  deep(face: number, x0: number, y0: number, x1: number, y1: number): boolean {
    if (tape) return false;
    for (const { i, j, key } of this.tilesIn(face, x0, y0, x1, y1)) {
      if (!this.submerged.getOrMake(key, () => deepTile(this.living, face, this.level, i, j))) return false;
    }
    return true;
  }
  *ready(face: number, x0: number, y0: number, x1: number, y1: number): Generator<undefined, void> {
    const [u0, v0] = this.uv(face, x0, y0), [u1, v1] = this.uv(face, x1, y1);
    const side = this.side, n = CELLS / 2 * two(this.level), from = (v: number) => Math.floor((v + 1) * n / side) * side;
    for (let y = from(Math.min(v0, v1)); y <= from(Math.max(v0, v1)); y += side) {
      for (let x = from(Math.min(u0, u1)); x <= from(Math.max(u0, u1)); x += side) {
        const key = `${face},${x},${y},${side}`;
        if (!this.blocks.has(key)) this.blocks.set(key, yield* this.making(face, x, y));
      }
    }
  }
  private *making(face: number, x: number, y: number, cells = this.side): Generator<undefined, Float32Array> {
    const w = this.living, R = w.radiusM, level = this.level, texel = texelM(R, level);
    const i = Math.floor(x / CELLS), j = Math.floor(y / CELLS);
    const { page, x0, y0, width: W, left, top, side } = neighbourhood(i, j, level, texel,
      tape ? undefined : [x - i * CELLS, y - j * CELLS, cells + 1]);
    const { sheet: s, fill, record } = livingPlaces(w, face, level, x0, y0, W, W, page);
    for (let o = 0; o < W * W; o++) { fill(o); if (o % W === W - 1) yield; }
    record();
    const t = new Float32Array(side * side * MANY), more: Parameters<Steps>[4] = [0, 0, 0, 0, 0, 0], seed = stream(this.seed, 'land.felled') >>> 8;
    // source: Earth sea salt reference, 35 g/kg
    const salinity = w.planet.solution ? w.planet.solution.saltGKg / 35 : 1;
    const bank = banks(s, W, (x, y) => { const u = nodeAt(level, x0 + x), v = nodeAt(level, y0 + y), l = 1 + u * u + v * v; return [texel * Math.sqrt(1 + v * v) / l, texel * Math.sqrt(1 + u * u) / l]; });
    const relief = reliefOf(s), h = (x: number, y: number) => relief[y * W + x]!;
    yield;
    for (let b = 0; b < side; b++, yield) for (let a = 0; a < side; a++) {
      const X = a + left, Y = b + top, o = Y * W + X, k = (b * side + a) * MANY, u = nodeAt(level, x0 + X), v = nodeAt(level, y0 + Y), d = direction(face, u, v), q = scale(d, R);
      const rise = steep(w, face, level, s, X, Y);
      const g = growing(w, d, s, o, rise, texel), ax = axesAt(d, face), near = 1 - bank.far[o]! / BANK_M, z = relief[o]!, over = Math.max(0, z - bank.level[o]!), C = g.T - 273.15;
      const low = (h(X - 3, Y) + h(X + 3, Y) + h(X, Y - 3) + h(X, Y + 3)) / 4 - z, dry = wetOf(C, 1e3 * g.R * takes(g.T) / g.losesM);
      const soaks = near > 0 ? smooth(0, 0.6, near) * exp(-over / 0.6) : 0, wide = dry + 0.22 * g.damp * (1 - dry), wet = wetter(sat(wide + 0.12 * clamp(low / 1.5, -1, 1) * smooth(0.05, 0.3, dry) - 0.1 * smooth(0.3, 0.9, g.tan)), soaks);
      t[k + F.h] = z; t[k + F.gx] = dot(rise, ax.x); t[k + F.gy] = dot(rise, ax.y); t[k + F.T] = C; t[k + F.wet] = wet; const day = daylight(w.planet, d); t[k + F.whole] = g.whole * day; t[k + F.snow] = g.snow; t[k + F.grass] = z < 0 ? 0 : Math.max(g.grass, 0.9 * smooth(0.04, 0.3, dry) * smooth(1, 8, C + 0.32 * swingAt(w, d)) * smooth(1.15, 0.55, g.tan) * (1 - g.snow) * day); t[k + F.rock] = g.rock; t[k + F.swing] = swingAt(w, d);
      t[k + F.soil] = sat((0.3 + 0.65 * smooth(0.02, 0.4, dry) * smooth(-14, 4, C + 0.32 * t[k + F.swing]!)) * smooth(1.05, 0.4, g.tan) + 0.3 * g.damp) * (z < 6 ? smooth(1.5, 6, z + (bank.sea[o] ? 0 : 6)) : 1);
      t[k + F.bank] = bank.inside[o] ? -5 - 40 * smooth(1.1, 1.6, bank.inside[o]!) : bank.far[o]!; t[k + F.salt] = bank.sea[o] ? sat(salinity * smooth(0, 0.7, near) * exp(-over / 1.5)) : 0;
      const burn = fireOf(C, dry), mean = burn > 12 ? Math.min(burn * 1.5, 170) : 170, luck = 0.5 + 0.5 * tanh(1.2 * noise(q[0] / 760, q[1] / 760, q[2] / 760, seed) + 0.3 * noise(q[0] / 240 + 70, q[1] / 240, q[2] / 240, seed));
      const age = t[k + F.age] = Math.max(4, -mean * log(1 - 0.97 * luck)), [px, py] = this.onFace(face, u, v);
      this.steps({ T: C, wet: wetter(sat(wide), soaks), swing: t[k + F.swing]!, age }, d, px, py, more); t.set(more, k + F.warmth);
    }
    return t;
  }
}
const wetter = (wet: number, soaks: number) => wet + (1 - wet) * soaks;
const sideways = (d: Vector3, face: number): Vector3 => { const a = face >> 1, e: Vector3 = [0, 0, 0]; e[(a + 2) % 3] = 1; return unit(add(e, scale(d, -dot(e, d)))); };
function axesAt(d: Vector3, face: number): { x: Vector3; y: Vector3; heading: number } {
  const e: Vector3 = [0, 0, 0]; e[((face >> 1) + 1) % 3] = 1;
  const x = unit(add(e, scale(d, -dot(e, d)))), t = standing(d, 0), heading = atan2(dot(x, [...inFrame(t, [0, 1, 0])] as Vector3), dot(x, [...inFrame(t, [1, 0, 0])] as Vector3));
  return { x, y: [...inFrame(standing(d, heading), [0, 1, 0])] as Vector3, heading };
}
function banks(s: LivingSheet, W: number, step: (x: number, y: number) => [number, number]) {
  const n = W * W, relief = reliefOf(s), far = new Float32Array(n).fill(BANK_M), level = new Float32Array(n).fill(-1e4), sea = new Uint8Array(n), inside = new Float32Array(n);
  for (let o = 0; o < n; o++) { const z = relief[o]!, v = s.water[o]!, dv = Math.max(0, 2 * v - 1), deep = z < 0 ? -z : v > 0.25 ? Math.max(0.05, DEEP_M * dv * dv) : 0; if (deep > 0) { far[o] = 0; inside[o] = deep; level[o] = Math.max(z, 0); sea[o] = Number(z < 0); } }
  const pass = (from: number, to: number, by: number) => { for (let y = from; y !== to; y += by) for (let x = from; x !== to; x += by) { const o = y * W + x, [a, b] = step(x, y), diag = hypot(a, b); for (const [p, q, m] of [[by, 0, a], [0, by, b], [by, by, diag], [-by, by, diag]] as const) { const X = x - p, Y = y - q; if (X < 0 || Y < 0 || X >= W || Y >= W) continue; const e = Y * W + X, r = far[e]! + m; if (r < far[o]!) { far[o] = r; level[o] = level[e]!; sea[o] = sea[e]!; } } } };
  pass(0, W, 1); pass(W - 1, -1, -1);
  return { far, level, sea, inside };
}
export const causeOf = (h: Here, wind = 3): Cause => { const fire = fireOf(h.T, h.wet); return { T: h.T, swing: h.swing, wet: h.wet, soil: h.soil, age: h.age, wind, ...fire && { fire }, graze: 0.25, ...h.salt > 0.05 && { salt: h.salt } }; };
