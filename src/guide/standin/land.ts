/**
 * STAND-IN. Maps of a world with ground, coarse (160 x 80), from its state alone. The real ones come from the planet's own generators; the finder
 * in places.ts only knows the type `Ground`. Good enough to ask where water falls and which crater is oldest; not good enough to look at.
 */
import { child, uniform, type Name } from '../../photometric/census/chance';
import { cos, exp, log, pow, sin } from '../../universe/det';
import type { State } from './world';

export interface Spot { lat: number; lon: number }
export interface Crater extends Spot { /** km. */ size: number; /** Gyr. */ age: number; depth: number }
export interface Vent extends Spot { /** m over its foot. */ rise: number; lava: boolean; /** Years between eruptions, 0: never stops. */ every: number }
export interface Arch extends Spot { /** m. */ span: number; high: number; by: 'sea' | 'wind' | 'river' | 'lava' }
export interface Storm extends Spot { /** km. */ size: number; /** Years it has blown. */ years: number; wind: number }
export interface Ground {
  w: number; h: number; /** km from cell to cell at the equator. */ cell: number;
  /** Metres over the sea, or over the mean ground where there is none. */ height: Float64Array;
  /** 0 land, 1 sea, 2 lake. */ water: Uint8Array; /** m3/s. */ flow: Float64Array; /** Cell it drains to, -1: none. */ down: Int32Array;
  /** Highest single fall of water in the cell, m. */ fall: Float64Array;
  /** Mean warmth, C; the year's half range. */ warm: Float64Array; range: Float64Array;
  /** m a year. */ rain: Float64Array; /** m thick. */ ice: Float64Array;
  /** Sunlit share of a year at the ground, 0 to 1. */ sun: Float64Array;
  craters: readonly Crater[]; vents: readonly Vent[]; arches: readonly Arch[]; storms: readonly Storm[];
}
const RAD = Math.PI / 180;
export const latOf = (g: Ground, i: number) => 90 - (Math.floor(i / g.w) + 0.5) * 180 / g.h;
export const lonOf = (g: Ground, i: number) => (i % g.w + 0.5) * 360 / g.w - 180;
export const cellAt = (g: Ground, s: Spot) => Math.min(g.h - 1, Math.max(0, Math.floor((90 - s.lat) / 180 * g.h))) * g.w + (Math.floor((s.lon + 180) / 360 * g.w) % g.w + g.w) % g.w;
const dir = (lat: number, lon: number): [number, number, number] => { const c = cos(lat * RAD); return [c * cos(lon * RAD), c * sin(lon * RAD), sin(lat * RAD)]; };
/** Square of the straight line between two places on a ball of radius 1. */
const apart2 = (a: readonly number[], b: readonly number[]) => (a[0]! - b[0]!) ** 2 + (a[1]! - b[1]!) ** 2 + (a[2]! - b[2]!) ** 2;

function hash(k: number, x: number, y: number, z: number) { let h = k ^ Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca6b) ^ Math.imul(z, 0xc2b2ae35); h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d); h = Math.imul(h ^ h >>> 12, 0x297a2d39); return ((h ^ h >>> 15) >>> 0) / 4294967296; }
function noise(k: number, x: number, y: number, z: number) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), a = f(x - X), b = f(y - Y), c = f(z - Z), at = (i: number, j: number, l: number) => hash(k, X + i, Y + j, Z + l), m = (p: number, q: number, t: number) => p + (q - p) * t;
  return m(m(m(at(0, 0, 0), at(1, 0, 0), a), m(at(0, 1, 0), at(1, 1, 0), a), b), m(m(at(0, 0, 1), at(1, 0, 1), a), m(at(0, 1, 1), at(1, 1, 1), a), b), c) * 2 - 1;
}
const spread = (n: Name): Spot => { const z = 2 * uniform(n, 1) - 1; return { lat: asin(z) / RAD, lon: 360 * uniform(n, 2) - 180 }; };
/** By halving, so that it has the same bits everywhere. */
function asin(z: number) { let a = -Math.PI / 2, b = Math.PI / 2; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (sin(m) < z) a = m; else b = m; } return (a + b) / 2; }

export function groundOf(s: State): Ground {
  const w = 160, h = 80, N = w * h, n = child(s.name, 7100), u = (l: number) => uniform(n, l), key = n.lo | 0, cell = 2 * Math.PI * s.radius / w;
  const height = new Float64Array(N), water = new Uint8Array(N), flow = new Float64Array(N), down = new Int32Array(N).fill(-1), fall = new Float64Array(N), warm = new Float64Array(N), range = new Float64Array(N), rain = new Float64Array(N), ice = new Float64Array(N), sun = new Float64Array(N);
  const g: Ground = { w, h, cell, height, water, flow, down, fall, warm, range, rain, ice, sun, craters: [], vents: [], arches: [], storms: [] };
  const P = Array.from({ length: N }, (_, i) => dir(latOf(g, i), lonOf(g, i)));
  // Relief: rock bears hills in inverse proportion to its pull.
  const tall = Math.min(5200 * pow(9.81 / s.g, 0.8), 14 * s.radius) * (0.5 + 0.9 * u(1)) * Math.min(1.2, 0.35 + 1.2 * s.fire), rough = 1.3 + 1.6 * u(2);
  const plates = Array.from({ length: s.fire > 0.18 ? 5 + Math.floor(9 * u(3)) : 0 }, (_, i) => { const c = child(n, 100 + i), o = spread(c), m = spread(child(c, 1)); return { at: dir(o.lat, o.lon), go: dir(m.lat, m.lon), up: uniform(c, 3) < 0.42 ? 1 : -0.6 }; });
  for (let i = 0; i < N; i++) {
    const p = P[i]!; let v = 0, a = 0.62, f = rough;
    for (let o = 0; o < 5; o++) { v += a * noise(key + o * 7919, p[0] * f + 9, p[1] * f + 9, p[2] * f + 9); a *= 0.5; f *= 2.1; }
    let e = v * 0.9;
    if (plates.length > 1) {
      let b = plates[0]!, c = b, db = 9, dc = 9;
      const bend = 0.22 * noise(key + 5, p[0] * 3, p[1] * 3, p[2] * 3);
      for (const q of plates) { const d = Math.sqrt(apart2(p, q.at)) + bend * q.at[0]; if (d < db) { c = b; dc = db; b = q; db = d; } else if (d < dc) { c = q; dc = d; } }
      const close = (b.go[0] - c.go[0]) * (c.at[0] - b.at[0]) + (b.go[1] - c.go[1]) * (c.at[1] - b.at[1]) + (b.go[2] - c.go[2]) * (c.at[2] - b.at[2]), r = exp(-(((dc - db) / 0.09) ** 2));
      e = 0.55 * e + 0.32 * b.up + r * Math.max(-0.8, Math.min(1.1, 0.8 * close)) * (0.6 + 0.4 * noise(key + 11, p[0] * 9, p[1] * 9, p[2] * 9));
    }
    height[i] = tall * e;
  }
  // Craters: more on old, bare, dead ground; air burns up the small ones and rain wears the rest.
  const keep = Math.min(1, s.age / 4) * (s.p > 0.3 ? 0.25 : 1) * (1 - 0.75 * Math.min(1, s.fire)) * (s.sea > 0.2 ? 0.5 : 1), craters: Crater[] = [], many = Math.floor(3 + 42 * keep * (0.4 + 0.6 * u(5)));
  for (let i = 0; i < many; i++) {
    const c = child(n, 300 + i), at = spread(c), size = Math.min(0.55 * s.radius, 30 * pow(1 - uniform(c, 3) * 0.998, -0.62)), age = s.age * (0.02 + 0.98 * Math.sqrt(uniform(c, 4))), depth = Math.min(tall * 0.9, 120 * pow(size, 0.5) * pow(9.81 / s.g, 0.3)) * (1 - 0.7 * (s.rain > 0.1 ? age / s.age : 0.2));
    craters.push({ ...at, size, age, depth });
    const q = dir(at.lat, at.lon), r = size / 2 / s.radius;
    for (let k = 0; k < N; k++) { const d2 = apart2(P[k]!, q); if (d2 > 5.8 * r * r) continue; const d = Math.sqrt(d2) / r; height[k]! += d < 1 ? -depth * (1 - d * d) * 0.9 : depth * 0.25 * exp(-(((d - 1.05) / 0.4) ** 2)); }
  }
  const vents: Vent[] = [], fires = Math.floor(s.fire * s.fire * 26 * (0.5 + u(6)) + (s.fire > 0.3 ? 1 : 0));
  for (let i = 0; i < fires; i++) {
    const c = child(n, 500 + i); let best = spread(c);
    if (plates.length) { let top = -1e9; for (let q = 0; q < 12; q++) { const t = spread(child(c, 10 + q)), v = Math.abs(height[cellAt(g, t)]!); if (v > top) { top = v; best = t; } } }
    const rise = tall * (0.25 + 0.95 * uniform(c, 5) * uniform(c, 6)); vents.push({ ...best, rise, lava: uniform(c, 7) < 0.25 + 0.5 * s.fire, every: uniform(c, 8) < 0.12 + 0.3 * s.fire ? 0 : exp(log(8) + 9 * uniform(c, 9) * (1.2 - s.fire)) });
    height[cellAt(g, best)]! += rise * 0.6;
  }
  // The sea fills the lowest share of the surface, weighed by the true size of the cells.
  const cosOf = Float64Array.from({ length: h }, (_, y) => cos((90 - (y + 0.5) * 180 / h) * RAD));
  const order = Array.from({ length: N }, (_, i) => i).sort((a, b) => height[a]! - height[b]! || a - b);
  let all = 0; for (const c of cosOf) all += c * w;
  let sum = 0, level = 0; for (const i of order) { sum += cosOf[Math.floor(i / w)]!; if (sum >= all * (s.sea > 0 ? s.sea : 0.5)) { level = height[i]!; break; } }
  for (let i = 0; i < N; i++) { height[i]! -= level; if (s.sea > 0 && height[i]! <= 0) water[i] = 1; }
  if (s.sea > 0) dryHollows(water, w, h);
  // Warmth, light, rain.
  const lapse = s.p > 0.02 ? 6.5e-3 * s.g / 9.81 * Math.min(1, s.p + 0.3) : 0, gap = s.locked ? 95 / Math.sqrt(0.4 + s.p) : 42 / Math.sqrt(0.5 + s.p) * (1 - s.tilt / 110);
  for (let i = 0; i < N; i++) {
    const p = P[i]!, y = Math.abs(p[2]), up = Math.max(0, height[i]!);
    const face = s.locked ? p[0] : 0; sun[i] = s.locked ? Math.max(0, face) : 0.5 * Math.max(0.05, 1 - y * y * 0.8);
    warm[i] = s.t + gap * (s.locked ? Math.max(-0.35, face) - 0.2 : 0.55 - y * y * 1.55) - lapse * up; if (warm[i]! < -268) warm[i] = -268;
    range[i] = s.locked ? 0 : s.tilt / 23 * 14 * y * (water[i] ? 0.4 : 1) * Math.min(1.6, Math.sqrt(s.year / 365)) / Math.sqrt(0.4 + s.p) + s.swing * 0.3;
  }
  if (s.rain > 0) {
    // Air goes along the rows, takes up water over the sea and lets it fall as it climbs.
    const got = new Float64Array(N); let total = 0;
    for (let y = 0; y < h; y++) {
      const lat = 90 - (y + 0.5) * 180 / h, way = Math.abs(lat) < 28 || Math.abs(lat) > 62 ? -1 : 1, belt = 0.55 + 0.75 * exp(-((lat / 11) ** 2)) + 0.4 * exp(-(((Math.abs(lat) - 48) / 13) ** 2)); let wet = 0.4;
      for (let k = 0; k < 2 * w; k++) { const x = ((way > 0 ? k : -k) % w + w) % w, i = y * w + x, b = y * w + ((x - way + w) % w), climb = Math.max(0, height[i]! - Math.max(0, height[b]!)) / 900; if (water[i]) wet = Math.min(1, wet + 0.14); const out = wet * Math.min(0.75, 0.055 * belt + 0.3 * climb); wet = Math.max(0.03, wet - out * 0.7); if (k >= w) got[i] = out; }
      for (let x = 0; x < w; x++) total += got[y * w + x]! * cosOf[y]!;
    }
    for (let i = 0; i < N; i++) rain[i] = got[i]! / (total / all) * s.rain;
  }
  for (let i = 0; i < N; i++) ice[i] = s.rain > 0 || s.kind === 'ice world' ? warm[i]! < -8 ? 4800 * (1 - exp(-(-8 - warm[i]!) * 85 * (water[i] ? 0.06 : 1) * (0.4 + Math.min(1.5, rain[i]! * 2 + 0.2)) * (0.5 + u(8)) / 4800)) : 0 : 0;
  if (s.rain > 0 && s.sea > 0) rivers(g, cosOf, n, s);
  // Arches: rare, where one worker has had long enough and the rock is strong for the pull.
  const arches: Arch[] = [];
  for (let i = 0; i < 40; i++) {
    const c = child(n, 700 + i), at = spread(c), k = cellAt(g, at), shore = !water[k] && [k - 1, k + 1, k - w, k + w].some(q => water[q] === 1);
    const by = shore && s.wind > 2 ? 'sea' : flow[k]! > 300 && !water[k] ? 'river' : !water[k] && s.wind > 3 && s.rain < 1 && rain[k]! < 0.3 && warm[k]! > -5 && uniform(c, 5) < 0.5 ? 'wind' : !water[k] && s.fire > 0.45 && uniform(c, 5) < 0.12 ? 'lava' : null;
    if (by && uniform(c, 6) < 0.16) { const span = (18 + 110 * uniform(c, 7) * uniform(c, 8)) * pow(9.81 / Math.max(1.5, s.g), 0.9); arches.push({ ...at, by, span, high: span * (0.4 + 0.9 * uniform(c, 9)) }); }
  }
  const storms: Storm[] = [];
  if (s.locked && s.sea > 0.2 && s.p > 0.3) storms.push({ lat: 8 * u(60) - 4, lon: 10 * u(61) - 5, size: s.radius * (0.5 + 0.5 * u(62)), years: Math.round(s.age * 1e8) * 10, wind: 18 + 30 * u(63) });
  return Object.assign(g, { craters, vents, arches, storms });
}
/** Storms are all there is to see on a world without ground. */
export function giantOf(s: State): Pick<Ground, 'storms'> {
  const n = child(s.name, 7200), many = 1 + Math.floor(3.5 * uniform(n, 1));
  return { storms: Array.from({ length: many }, (_, i) => { const c = child(n, 10 + i), v = (l: number) => uniform(c, l); return { lat: Math.round(130 * v(1) - 65), lon: Math.round(360 * v(2) - 180), size: s.radius * (0.05 + 0.32 * v(3) * v(4)), years: Math.round(exp(log(2) + 8.2 * v(5) * v(6))), wind: 40 + 260 * v(7) * v(8) }; }) };
}
/** Low ground that no arm of the sea reaches is land: a patch of under 14 cells with shore all round. */
function dryHollows(water: Uint8Array, w: number, h: number) {
  const seen = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (water[i] === 1 && !seen[i]) {
    const q = [i]; seen[i] = 1;
    for (let a = 0; a < q.length; a++) { const x = q[a]! % w, y = Math.floor(q[a]! / w); for (const j of [y * w + (x + 1) % w, y * w + (x + w - 1) % w, ...(y ? [(y - 1) * w + x] : []), ...(y < h - 1 ? [(y + 1) * w + x] : [])]) if (water[j] === 1 && !seen[j]) { seen[j] = 1; q.push(j); } }
    if (q.length < 14) for (const j of q) water[j] = 0;
  }
}
/** Fills hollows from the sea up, so that every drop has a way out or a lake to end in, then adds the rain down the ways. */
function rivers(g: Ground, cosOf: Float64Array, n: Name, s: State) {
  const { w, h, height, water, flow, down, rain, warm, fall } = g, N = w * h, seen = new Uint8Array(N), top = Float64Array.from(height), heap: number[] = [], order: number[] = [];
  const less = (a: number, b: number) => top[a]! < top[b]! || top[a] === top[b] && a < b;
  const push = (i: number) => { let k = heap.push(i) - 1; while (k) { const p = (k - 1) >> 1; if (!less(heap[k]!, heap[p]!)) break; [heap[k], heap[p]] = [heap[p]!, heap[k]!]; k = p; } };
  const pop = () => { const r = heap[0]!, l = heap.pop()!; if (heap.length) { heap[0] = l; let k = 0; for (;;) { let m = k; for (const c of [2 * k + 1, 2 * k + 2]) if (c < heap.length && less(heap[c]!, heap[m]!)) m = c; if (m === k) break; [heap[k], heap[m]] = [heap[m]!, heap[k]!]; k = m; } } return r; };
  for (let i = 0; i < N; i++) if (water[i] === 1) { seen[i] = 1; push(i); }
  // Dry deep hollows keep their own floor: lakes without a way out.
  for (let i = 0; i < N; i++) if (!water[i] && rain[i]! < 0.18 * s.rain && height[i]! < 0.45 * height[(i + w) % N]! && uniform(child(n, 4000 + i), 1) < 0.02) { seen[i] = 1; push(i); }
  while (heap.length) {
    const i = pop(), x = i % w, y = Math.floor(i / w); order.push(i);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const Y = y + dy; if (Y < 0 || Y >= h || !dx && !dy) continue; const j = Y * w + (x + dx + w) % w; if (seen[j]) continue; seen[j] = 1; down[j] = i; if (top[j]! < top[i]!) { const deep = top[i]! - top[j]!; if (deep > 25 && deep < 450 && rain[j]! > 0.35) water[j] = 2; top[j] = top[i]!; } push(j); }
  }
  const area = (i: number) => g.cell * g.cell * cosOf[Math.floor(i / w)]! * 1e6;
  for (let k = order.length - 1; k >= 0; k--) { const i = order[k]!; if (water[i] === 1) continue; flow[i]! += warm[i]! < -5 ? 0 : Math.max(0, rain[i]! - 0.32 * Math.max(0.1, Math.min(1, (warm[i]! + 10) / 35))) * area(i) / 31557600; const d = down[i]!; if (d >= 0 && water[d] !== 1) flow[d]! += flow[i]!; }
  for (let i = 0; i < N; i++) {
    const d = down[i]!; if (d < 0 || water[i] || flow[i]! < 2 || warm[i]! < -2) continue;
    const c = child(n, 9000 + i), drop = Math.max(0, height[i]! - Math.max(0, height[d]!)), hard = uniform(c, 1); fall[i] = drop * hard * hard * hard * (0.12 + 0.5 * uniform(c, 2));
  }
  for (let i = 0; i < N; i++) height[i] = water[i] === 2 ? top[i]! : height[i]!;
}
