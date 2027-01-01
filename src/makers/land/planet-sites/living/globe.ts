import { eastOf } from '../../../../core/physics/frames/stand';
import { areaWeight, catchments } from './catchments';
import { asin, atan2, cos, exp, hypot, positivePower, pow, pow2, sin, tanh, two } from '../../../../core/math/det';
import { hadleyEdgeRad } from '../../../../core/physics/matter/circulation';
import { profileMs } from '../../../../core/tape/profile';
import { tape } from '../../../../core/tape/record';
import { atOnce } from '../../../cosmos/galaxy/slices';
import { direction } from '../../../../core/math/geometry/cube';
import { clamp, cross, dot, hash4, mix, noise, sat, scale, add, smooth, unit, slope } from '../../terrain/noise';
import { warmthAcross, warmthFromAfar, type WarmthFromAfar, buildWorldClimateSteps, gridOf, climateRecordFromPlanet, type FinerMaps, type WorldClimate } from '../../climate';
import { vapourShare } from '../../../../core/physics/matter/vapour';
import { climbOf, FALLS_WITHIN_KM, rainOfClimb, shareOfRain } from '../../../../core/physics/matter/hill-climate';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { wet, type Planet, type PlanetSort } from './record';
import { crustOf, smoothAt, ventsNear, volcano, type Crust } from './crust';
import { balance, settle, type Basins, type Nodes } from './basins';
import type { RiverRouting } from '../../waters/rivers/runoff';

export const GLOBE_SIDE = 192, CLIMATE_SIDE = 48;
const NODES = (n: number) => 6 * (n + 1) * (n + 1);
const place = (n: number, i: number): Vector3 => { const w = n + 1, f = Math.floor(i / (w * w)), r = i - f * w * w; return direction(f, 2 * (r % w) / n - 1, 2 * Math.floor(r / w) / n - 1); };

export function readAt(t: Float32Array, n: number, d: Vector3): number {
  const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!), f = 2 * a + Number(d[a]! < 0), w = n + 1;
  const u = (d[(a + 1) % 3]! / m + 1) * n / 2, v = (d[(a + 2) % 3]! / m + 1) * n / 2, i = Math.min(Math.floor(u), n - 1), j = Math.min(Math.floor(v), n - 1), p = u - i, q = v - j, o = (f * w + j) * w + i;
  return (t[o]! * (1 - p) + t[o + 1]! * p) * (1 - q) + (t[o + w]! * (1 - p) + t[o + w + 1]! * p) * q;
}

const warped = (d: Vector3, f: number, a: number, s: number): Vector3 => {
  const q = scale(d, f), o: Vector3 = [0, 0, 0];
  for (let k = 0; k < 3; k++) o[k] = noise(q[0] + 31 * k, q[1] - 17 * k, q[2], s + k) + 0.5 * noise(2 * q[0], 2 * q[1] + 11 * k, 2 * q[2], s + 7 + k);
  return unit(add(d, scale(o, a)));
};
const sum = (d: Vector3, f: number, n: number, H: number, s: number) => { let v = 0; const decay = pow2(-H); for (let k = 0, a = 1; k < n; k++, a *= decay, f *= 2.03) v += a * noise(d[0] * f, d[1] * f, d[2] * f, s + 13 * k); return v; };

function inland(o: NonNullable<Planet['outlines']>[number], lat: number, lon: number): number {
  let near = Infinity, inside = false; const wide = Math.max(0.05, cos(lat * Math.PI / 180));
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [a, b] = o[i]!, [c, d] = o[j]!, x = (b - lon) * wide, y = a - lat, u = (d - b) * wide, v = c - a, k = clamp(-(x * u + y * v) / (u * u + v * v || 1), 0, 1); near = Math.min(near, hypot(x + k * u, y + k * v));
    if (a > lat !== c > lat && lon < (d - b) * (lat - a) / (c - a) + b) inside = !inside;
  }
  return inside ? near : -near;
}
export interface Large { land: number; range: number; rough: number }
export function large(p: Planet, d: Vector3): Large {
  const w = warped(d, 1.7, 0.2, p.seed), s = p.seed;
  const belt = Math.abs(sum(w, 1.5, 3, 0.9, s + 200)), young = smooth(0.42, 0.02, belt) * smooth(-0.9, 0.5, noise(d[0] * 2.3, d[1] * 2.3, d[2] * 2.3, s + 230)), old = smooth(0.25, 0, Math.abs(sum(w, 2.6, 2, 0.9, s + 260))) * 0.35;
  const range = Math.max(young, old);
  if (p.outlines) {
    // source: dinosaurs/impact.py
    const lat = asin(clamp(d[2], -1, 1)) * 180 / Math.PI, lon = atan2(d[1], d[0]) * 180 / Math.PI, deg = Math.max(...p.outlines.map(o => inland(o, lat, lon)));
    return { land: 0.95 * tanh(0.4 * deg) + 0.16 * sum(d, 1.9, 7, 0.72, s + 100) + 0.1 * range * smooth(0, 2, deg), range: range * smooth(-1, 3, deg), rough: sat(0.25 + 0.9 * range) };
  }
  return { land: 1.0 * sum(w, 0.85, 1, 1, s + 90) + 0.62 * sum(w, 1.9, 7, 0.85, s + 100) + 0.22 * range, range, rough: sat(0.25 + 0.9 * range + 0.18 * noise(d[0] * 9, d[1] * 9, d[2] * 9, s + 270)) };
}
export function broad(l: Large, shore: number, p: Planet): number {
  const x = l.land - shore, up = 9.81 / p.gravity;
  if (x > 0) return up * (900 * pow(x, 1.35) + 1700 * positivePower(l.range, 1.6) * smooth(0, 0.35, x));
  const deep = -x;
  return -(150 * smooth(0, 0.16, deep) + 3900 * smooth(0.12, 0.6, deep) + 1300 * smooth(0.6, 1.8, deep)) * Math.min(up, 1.6) + 900 * l.range * smooth(0.2, 0.5, deep);
}

const SHAPE_W = [[150, 0], [71, 1], [34, 2]].map(([l, k]) => [l!, k!, pow(l! / 220, .8)] as const);
const EARTH_KM = 6371;
// source: makers/land/terrain/geology/rust/src/globe/mod.rs Struct::base, height by 0.8 power of wavelength
function wavesAt(seed: number, d: Vector3): number {
  let wave = 0;
  for (const [l, k, w] of SHAPE_W) wave += w * noise(d[0] * EARTH_KM / l, d[1] * EARTH_KM / l, d[2] * EARTH_KM / l, seed + 640 + k);
  return wave;
}
interface Swell { broadM: number; range: number; swellM: number; wave: number }
function swellAt(c: Crust, seed: number, d: Vector3): Swell {
  const broadM = smoothAt(c.h, c.n, d, readAt), range = sat(smoothAt(c.range, c.n, d, readAt)), land = smooth(-1500, -100, broadM);
  return { broadM, range, swellM: 210 - 148 * land + 300 * range * land, wave: wavesAt(seed, d) };
}
const SHORE_RING = Array.from({ length: 8 }, (_, k) => [0.03 * cos(k * Math.PI / 4), 0.03 * sin(k * Math.PI / 4)] as const);
const TWO32 = two(32);
const WIND_STEP = 0.0069;
// source: MEASURED on 200,000 pairs of `noise`, likeness of two places r cells apart: 0.97 at 0.1, 0.73 at 0.3, 0.25 at 0.6
const alikeAt = (r: number) => exp(-3.35 * r * r);

export function shape(c: Crust, p: Planet, d: Vector3): { h: number; range: number; rough: number; swell: Swell } {
  const swell = swellAt(c, p.seed, d), { broadM, range, swellM, wave } = swell;
  return { h: broadM + wave * swellM, range, rough: sat(.22 + .9 * range + .18 * noise(d[0] * 9, d[1] * 9, d[2] * 9, p.seed + 270)), swell };
}

export const REACH = 10;
export interface GlobeForm { shore: number; crust?: Crust; h: Float32Array; side: number }

export interface Globe {
  seed: number;
  climateSide?: number;
  shore: number;
  warmth: Float32Array; rain: Float32Array; heaps: Float32Array; decks: Float32Array; high: Float32Array; east: Float32Array; north: Float32Array;
  // source: OURS, the water a year's light could lift if all its heat went into vapour, m; times vapourShare it is what a wet place loses
  thirst: Float32Array;
  moist: Float32Array; flows: Float32Array;
  inland: Float32Array;
  rivers: Float32Array;
  riverRouting?: RiverRouting;
  lakes: Float32Array;
  start: Uint32Array; list: Uint32Array;
  crust?: Crust; basins?: Basins;
  seasonal: WorldClimate;
  ms: number;
}
export const BIN_SIDE = 64;

export function rainAt(g: Globe, d: Vector3, own?: Swell): number {
  const side = g.climateSide ?? CLIMATE_SIDE, rain = Math.max(0, smoothAt(g.rain, side, d, readAt)), { crust } = g;
  if (!crust || !(rain > 0)) return rain;
  const e = readAt(g.east, side, d), n = readAt(g.north, side, d), speed = hypot(e, n);
  if (!(speed > 0)) return rain;
  const step = Math.min(FALLS_WITHIN_KM / EARTH_KM, WIND_STEP * speed), E = eastOf(d), M = cross(d, E);
  const { swellM, wave } = own ?? swellAt(crust, g.seed, d);
  const riseM = swellM * (wave - wavesAt(g.seed, unit(add(d, add(scale(E, -step * e / speed), scale(M, -step * n / speed))))));
  return rain * shareOfRain(riseM, swellM * Math.sqrt(SHAPE_W.reduce((sum, [l, , w]) => sum + 2 * w * w * (1 - alikeAt(step * EARTH_KM / l)), 0)));
}
export const finerClimate = (g: Globe, d: Vector3, own?: Swell): FinerMaps => ({ seaLevelKelvin: smoothAt(g.warmth, g.climateSide ?? CLIMATE_SIDE, d, readAt), annualRainMYr: rainAt(g, d, own) });

const afar = new WeakMap<PlanetSort, WarmthFromAfar>();
function bandsOf(p: PlanetSort): WarmthFromAfar {
  const had = afar.get(p);
  if (had) return had;
  const made = warmthFromAfar(climateRecordFromPlanet(p, 6.371e6, { lapseKM: lapse(p), hasWater: wet(p) }), p.warmth);
  afar.set(p, made);
  return made;
}
export const level = (p: PlanetSort, sin: number): number => warmthAcross(bandsOf(p), sin);
const starUp = (d: Vector3) => d[0];
export const daylight = (p: Planet, d: Vector3): number => p.still ? smooth(-0.03, 0.1, starUp(d)) : 1;
export const levelAt = (p: PlanetSort, d: Vector3): number => level(p, p.still ? starUp(d) : d[2]);
export const lapse = (p: PlanetSort) => 0.0065 * p.gravity / 9.81 * (p.gases.h2 ? 0.3 : 1);
export const cellEdge = (p: Planet) => hadleyEdgeRad(2 * Math.PI / p.day);

export { eastOf };

export function globe(p: Planet, radiusM: number, keepRouting = false): Globe { return atOnce(globeSteps(p, radiusM, keepRouting)); }

// source: OURS, every seventh corner of the finished net, so that the first form of a world has the sea of the finished one
const SHORE_EVERY = 7;
function shoreOf(p: Planet, landAt = (i: number) => Math.fround(large(p, place(GLOBE_SIDE, i)).land)): number {
  if (p.outlines) return 0;
  const count = Math.ceil(NODES(GLOBE_SIDE) / SHORE_EVERY), land = new Float32Array(count), dirs = new Float32Array(3 * count);
  for (let k = 0; k < count; k++) { land[k] = landAt(k * SHORE_EVERY); dirs.set(place(GLOBE_SIDE, k * SHORE_EVERY), 3 * k); }
  const lowestFirst = Array.from(land, (_, k) => k).sort((a, b) => land[a]! - land[b]!), area = (k: number) => areaWeight(dirs, k);
  const whole = lowestFirst.reduce((sum, k) => sum + area(k), 0);
  let shore = land[lowestFirst[0]!]! - 1, drowned = 0;
  for (const k of lowestFirst) { drowned += area(k); if (drowned > p.water * whole) break; shore = land[k]!; }
  return shore;
}

function* continents(p: Planet, side: number, known?: number) {
  const n1 = NODES(side), h = new Float32Array(n1), dirs = new Float32Array(3 * n1), all = new Float32Array(n1), parts: Large[] = new Array(n1);
  for (let i = 0; i < n1; i++) {
    const d = place(side, i), l = large(p, d);
    parts[i] = l; all[i] = l.land;
    dirs[3 * i] = d[0]; dirs[3 * i + 1] = d[1]; dirs[3 * i + 2] = d[2];
    if ((i + 1) % (NODES(side) / 6) === 0) yield;
  }
  const shore = known ?? (side === GLOBE_SIDE ? shoreOf(p, i => all[i]!) : shoreOf(p));
  for (let i = 0; i < n1; i++) h[i] = broad(parts[i]!, shore, p);
  tape?.step('globe: plates and shore', { water: p.water, seed: p.seed }, { shore, height: h }, { kind: 'faces', side: side + 1, values: h.slice() });
  yield;
  return { shore, h, dirs, side };
}

function* plates(p: Planet, radiusM: number, side: number, crust: Crust) {
  const n1 = NODES(side), h = new Float32Array(n1), dirs = new Float32Array(3 * n1), deep = new Float32Array(n1), cell = radiusM * Math.PI / 2 / side;
  for (let i = 0; i < n1; i++) {
    const d = place(side, i);
    dirs[3 * i] = d[0]; dirs[3 * i + 1] = d[1]; dirs[3 * i + 2] = d[2];
    h[i] = shape(crust, p, d).h;
    for (const v of ventsNear(crust, [d], cell)) h[i] = volcano(crust, v, d, radiusM, h[i]!, cell);
    deep[i] = readAt(crust.thickKm, crust.n, d);
    if ((i + 1) % (NODES(side) / 6) === 0) yield;
  }
  return { shore: 0, crust, h, dirs, deep, side };
}

export interface WorldForm { readonly shore: number; readonly crust?: Crust }
export const worldForm = (p: Planet, radiusM: number): WorldForm => p.tectonics ? { shore: 0, crust: crustOf(p, radiusM) } : { shore: shoreOf(p) };

// source: geology check_grid minimum 4; the crust and the shore are the finished ones, for plates of 4 squares a face stood 1.8 km off at half of 200 spots of seed 1 A3
const FIRST_SIDE = 4;
export function firstForm(p: Planet, radiusM: number, form = worldForm(p, radiusM)): GlobeForm {
  const side = 2 * FIRST_SIDE;
  const { shore, h, crust } = form.crust ? atOnce(plates(p, radiusM, side, form.crust)) : { ...atOnce(continents(p, side, form.shore)), crust: undefined };
  return { shore, h, crust, side };
}

export function firstClimate(p: Planet, radiusM: number, form: GlobeForm): Globe {
  const startMs = profileMs();
  const { shore, crust, side, h } = form;
  const air = atOnce(climate(p, radiusM, h, side, side, FIRST_SIDE));
  const rivers = new Float32Array(0), lakes = new Float32Array(0);
  return { seed: p.seed, shore, crust, ...air, climateSide: side, rivers, lakes, ...sorted(rivers, lakes, radiusM), ms: profileMs() - startMs };
}

export function* globeSteps(p: Planet, radiusM: number, keepRouting = false, form?: WorldForm): Generator<void, Globe> {
  const t0 = profileMs();
  if (p.tectonics) {
    yield;
    const crust = form?.crust ?? crustOf(p, radiusM);
    yield;
    const { h, dirs, deep } = yield* plates(p, radiusM, GLOBE_SIDE, crust);
    const around = nodes(dirs), basins = settle(h, deep, around);
    yield;
    const air = yield* climate(p, radiusM, h.map((x, i) => basins.shut[i] ? Math.max(x, 2) : x));
    yield;
    const water = wet(p) && p.rivers !== false ? rivers(p, radiusM, h, dirs, air.seasonal.solution, air.warmth, keepRouting, basins, around) : { rivers: new Float32Array(0), lakes: new Float32Array(0) };
    return { seed: p.seed, shore: 0, ...air, ...water, ...sorted(water.rivers, water.lakes, radiusM), crust, basins, ms: profileMs() - t0 };
  }
  const { h, dirs, shore } = yield* continents(p, GLOBE_SIDE, form?.shore);
  const air = yield* climate(p, radiusM, h);
  tape?.step('globe: winds, warmth and rain', { pressure: p.pressure, day: p.day, tilt: p.tilt }, air);
  yield;
  const water = wet(p) && p.rivers !== false ? rivers(p, radiusM, h, dirs, air.seasonal.solution, air.warmth, keepRouting) : { rivers: new Float32Array(0), lakes: new Float32Array(0) };
  tape?.step('globe: rivers and lakes', { rivers: p.rivers !== false }, water);
  return { seed: p.seed, shore, ...air, ...water, ...sorted(water.rivers, water.lakes, radiusM), ms: profileMs() - t0 };
}

function* climate(p: Planet, radiusM: number, h: Float32Array, side = GLOBE_SIDE, climateSide = CLIMATE_SIDE, cells = 16) {
  const n = NODES(climateSide), f = () => new Float32Array(n), warmth = f(), rain = f(), heaps = f(), decks = f(), high = f(), thirst = f(), east = f(), north = f(), flows = f(), shores = f(), moist = f(), wetWorld = wet(p);
  const seasonal = yield* buildWorldClimateSteps(climateRecordFromPlanet(p, radiusM, { lapseKM: lapse(p), hasWater: wetWorld }), d => readAt(h, side, d), { n: cells });
  const sol = seasonal.solution, grid = gridOf(sol.cellsAFace);
  for (let i = 0; i < n; i++) {
    const d = place(climateSide, i), E = eastOf(d), M = cross(d, E);
    const dx = d[0], dy = d[1], dz = d[2];
    const e = grid.read(sol.meanWindEastMS, dx, dy, dz), v = grid.read(sol.meanWindNorthMS, dx, dy, dz);
    east[i] = e;
    north[i] = v;
    warmth[i] = grid.read(sol.meanSeaLevelK, dx, dy, dz);
    thirst[i] = grid.read(sol.annualPetMYr, dx, dy, dz) / vapourShare(grid.read(sol.meanTempK, dx, dy, dz), p.pressure);
    const rHum = sat(grid.read(sol.meanHumidity, dx, dy, dz));
    moist[i] = rHum;
    if (wetWorld) {
      let land = 0;
      for (const [ce, sm] of SHORE_RING) land += smooth(-60, 60, readAt(h, side, unit(add(d, add(scale(E, ce), scale(M, sm)))))) / 8;
      shores[i] = land;
      flows[i] = grid.read(sol.currentWarmingK, dx, dy, dz) * (1 - land);
      const upwind = unit(add(d, add(scale(E, -WIND_STEP * e), scale(M, -WIND_STEP * v))));
      const hHere = Math.max(readAt(h, side, d), 0), hUp = Math.max(readAt(h, side, upwind), 0);
      const upSlope = climbOf(hHere - hUp);
      const lee = 1 - 0.65 * sat(-upSlope), lift = Math.max(upSlope, 0);
      rain[i] = Math.max(0, grid.read(sol.annualRainMYr, dx, dy, dz) * rainOfClimb(upSlope));
      heaps[i] = clamp((grid.read(sol.meanHeaps, dx, dy, dz) + 0.14 * lift * rHum) * lee, 0.01, 0.55);
      decks[i] = clamp((grid.read(sol.meanDecks, dx, dy, dz) + 0.40 * lift * rHum) * lee, 0, 0.88);
      high[i] = sat(grid.read(sol.meanHigh, dx, dy, dz));
    } else {
      high[i] = sat(grid.read(sol.meanHigh, dx, dy, dz));
    }
  }
  return { warmth, rain, thirst, heaps, decks, high, east, north, moist, flows, inland: shores, seasonal };
}

function nodes(dirs: Float32Array): Nodes & { dir(i: number): Vector3 } {
  const w = GLOBE_SIDE + 1, n = dirs.length / 3, same = new Int32Array(n);
  const nodeOf = (d: Vector3): number => { const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!), f = 2 * a + Number(d[a]! < 0); return (f * w + Math.round((d[(a + 2) % 3]! / m + 1) * GLOBE_SIDE / 2)) * w + Math.round((d[(a + 1) % 3]! / m + 1) * GLOBE_SIDE / 2); };
  const dir = (i: number): Vector3 => [dirs[3 * i]!, dirs[3 * i + 1]!, dirs[3 * i + 2]!];
  for (let i = 0; i < n; i++) { const x = i % w, y = Math.floor(i / w) % w; same[i] = x && y && x < GLOBE_SIDE && y < GLOBE_SIDE ? i : nodeOf(dir(i)); }
  const near = (i: number): number[] => {
    const x = i % w, y = Math.floor(i / w) % w, f = Math.floor(i / (w * w)), out: number[] = [];
    for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (a || b) {
      const X = x + a, Y = y + b, j = X >= 0 && Y >= 0 && X <= GLOBE_SIDE && Y <= GLOBE_SIDE ? same[(f * w + Y) * w + X]! : nodeOf(direction(f, 2 * X / GLOBE_SIDE - 1, 2 * Y / GLOBE_SIDE - 1)), k = same[j]!;
      if (k !== i && !out.includes(k)) out.push(k);
    }
    return out;
  };
  return { same, near, dir };
}

// source: Barnes et al. 2014 (priority-flood)
function rivers(p: Planet, radiusM: number, h: Float32Array, dirs: Float32Array, climate: WorldClimate['solution'], warmth: Float32Array, keepRouting: boolean, basins?: Basins, around = nodes(dirs)): { rivers: Float32Array; lakes: Float32Array; riverRouting?: RiverRouting } {
  const n = h.length, { same, near, dir } = around, sea = (i: number) => h[i]! <= 0 && !basins?.shut[i], to = new Int32Array(n).fill(-1), order: number[] = [];
  const flooded = (height: (i: number) => number, rise: (i: number) => number, tell?: { to: Int32Array; order: number[] }) => {
    const fill = new Float32Array(n), seen = new Uint8Array(n);
    const heap: number[] = [], less = (a: number, b: number) => fill[a]! < fill[b]! || fill[a] === fill[b] && a < b;
    const push = (i: number) => { let k = heap.push(i) - 1; while (k) { const u = k - 1 >> 1; if (!less(i, heap[u]!)) break; heap[k] = heap[u]!; k = u; } heap[k] = i; };
    const pop = (): number => { const top = heap[0]!, last = heap.pop()!; if (heap.length) { let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && less(heap[c + 1]!, heap[c]!)) c++; if (!less(heap[c]!, last)) break; heap[k] = heap[c]!; k = c; } heap[k] = last; } return top; };
    for (let i = 0; i < n; i++) if (same[i] === i && sea(i)) { seen[i] = 1; fill[i] = 0; if (near(i).some(j => !sea(j))) push(i); }
    while (heap.length) {
      const i = pop(); if (tell && !sea(i)) tell.order.push(i);
      for (const j of near(i)) if (!seen[j]) { seen[j] = 1; if (tell) tell.to[j] = i; fill[j] = Math.max(height(j), fill[i]! + rise(j)); push(j); }
    }
    return fill;
  };
  const ground = (i: number) => { const d = dir(i); return h[i]! + (h[i]! > 0 ? 160 * noise(d[0] * 40, d[1] * 40, d[2] * 40, p.seed + 500) : 0); };
  const step = basins ? (i: number) => 0.05 * exp(4.6 * hash4(i, 5, 0, p.seed) / TWO32) : () => 0.4;
  const fill = flooded(ground, step, { to, order });
  const flow = new Float64Array(n), keeps = new Float64Array(n).fill(1), cell = radiusM * Math.PI / 2 / GLOBE_SIDE, out: number[] = [], lakes: number[] = [], jit = (i: number): Vector3 => {
    const d = dir(i), E = eastOf(d), M = cross(d, E), a = 2 * Math.PI * hash4(i, 1, 0, p.seed) / TWO32, r = 0.36 * cell / radiusM * Math.sqrt(hash4(i, 2, 0, p.seed) / TWO32);
    return unit(add(d, add(scale(E, r * cos(a)), scale(M, r * sin(a)))));
  };
  const { runs, lacks, landRainM3S, coastal } = catchments(climate, gridOf(climate.cellsAFace), order, dirs, same);
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k]!;
    flow[i]! += runs[i]!;
    if (to[i]! >= 0) flow[to[i]!]! += flow[i]!;
  }
  const LEAST = 60, under = basins && balance(basins, around, { h, ground, fill, spill: flooded(i => h[i]!, () => 0), to, flow, order, needs: i => lacks[i]!, runs, keeps, sea, step });
  for (const i of coastal.values()) flow[i]! += runs[i]!;
  let toSeaM3S = 0, inlandM3S = 0;
  if (keepRouting) {
    for (let i = 0; i < n; i++) {
      if (to[i]! >= 0) continue;
      if (sea(i)) toSeaM3S += flow[i]!;
      else inlandM3S += flow[i]!;
    }
  }
  const reachStarts: number[] | undefined = keepRouting ? [] : undefined;
  const course = new Float32Array(n); for (const i of order) { const j = to[i]!; if (flow[i]! < LEAST || j < 0) continue; const fall = Math.max(fill[i]! - Math.max(fill[j]!, 0), 0) / cell; course[i] = Math.max(course[i]!, fall); course[j] = Math.max(course[j]!, fall); }
  for (const i of order) {
    const j = to[i]!; if (flow[i]! < LEAST || j < 0 || under?.[i] === 1) continue;
    reachStarts?.push(i);
    out.push(...jit(i), ...jit(j), fill[i]!, !sea(j) ? fill[j]! : 0, flow[i]!, Math.max(flow[j]!, flow[i]!));
    const dip = fill[i]! - h[i]!, luck = hash4(i, 3, 0, p.seed) / TWO32, cool = readAt(warmth, CLIMATE_SIDE, dir(i)) - lapse(p) * h[i]!;
    if (h[i]! > 0 && !basins?.at[i] && fill[i]! > 6 && (dip > 260 || luck < (cool < 280 ? 0.16 : 0.05))) { const u4 = hash4(i, 4, 0, p.seed) / TWO32; lakes.push(...jit(i), Math.min(cell * (0.07 + 0.2 * u4 * u4), 25 / Math.max(course[i]!, 1e-6)), fill[i]!, 25 + 0.25 * Math.min(Math.max(dip, 0), 800)); }
  }
  const riverRouting: RiverRouting | undefined = reachStarts && {
    annual: { landRainM3S, toSeaM3S, inlandM3S },
    cellM: cell, downstream: to, directions: dirs, reachStarts: Uint32Array.from(reachStarts),
    runoffM3S: runs, meanDischargeM3S: flow, throughShare: keeps, submerged: under,
  };
  return { rivers: Float32Array.from(out), lakes: Float32Array.from(lakes), riverRouting };
}
export const LAKE = 6;

function sorted(rivers: Float32Array, lakes: Float32Array, radiusM: number): { start: Uint32Array; list: Uint32Array } {
  const cells: number[][] = Array.from({ length: 6 * BIN_SIDE * BIN_SIDE }, () => []), R = rivers.length / REACH, L = lakes.length / LAKE;
  const put = (d: Vector3, id: number) => { const c = cells[cellOf(d)]!; if (c[c.length - 1] !== id && !c.includes(id)) c.push(id); };
  const E = 1 / BIN_SIDE;
  const about = (d: Vector3, r: number, id: number) => { const e = eastOf(d), m = cross(d, e), k = Math.ceil(r / E); for (let a = -k; a <= k; a++) for (let b = -k; b <= k; b++) put(unit(add(d, add(scale(e, a * r / k), scale(m, b * r / k)))), id); };
  for (let i = 0; i < R; i++) { const o = i * REACH, a: Vector3 = [rivers[o]!, rivers[o + 1]!, rivers[o + 2]!], b: Vector3 = [rivers[o + 3]!, rivers[o + 4]!, rivers[o + 5]!]; for (let k = 0; k <= 4; k++) about(unit(add(scale(a, 1 - k / 4), scale(b, k / 4))), VALLEY_M / radiusM, i); }
  for (let i = 0; i < L; i++) { const o = i * LAKE; about([lakes[o]!, lakes[o + 1]!, lakes[o + 2]!], lakeReachM(lakes[o + 3]!) / radiusM, R + i); }
  const start = new Uint32Array(cells.length + 1), list: number[] = [];
  cells.forEach((c, k) => { start[k] = list.length; list.push(...c); });
  start[cells.length] = list.length;
  return { start, list: Uint32Array.from(list) };
}
export const VALLEY_M = 42000;
export const lakeReachM = (r: number) => 2.6 * r + 14000;
export function cellOf(d: Vector3): number {
  const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!), f = 2 * a + Number(d[a]! < 0), q = (v: number) => Math.min(BIN_SIDE - 1, Math.floor((v / m + 1) * BIN_SIDE / 2));
  return (f * BIN_SIDE + q(d[(a + 2) % 3]!)) * BIN_SIDE + q(d[(a + 1) % 3]!);
}
void dot; void mix; void slope;
