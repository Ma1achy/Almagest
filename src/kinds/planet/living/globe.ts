/**
 * The slow map of one planet, made once on the processor: heights of its large forms, warmth, rain, and where its water runs. Pure numbers
 * from the record; the pages of the ground, the clouds and the shaders only read it. Nodes lie on the edges of the cube's faces, and every value
 * is a function of the node's place, so neighbours agree there.
 *
 * Climate: makers/land/climate, twelve months solved; its means over the year are laid finer here by the slopes that face the wind.
 */
import { tape } from '../../../core/tape';
import { atOnce } from '../../../makers/galaxy/slices';
import { direction } from '../../../core/math/cube';
import { clamp, cross, dot, hash4, mix, noise, sat, scale, add, smooth, unit, slope } from '../../../makers/land/noise';
import { warmthAcross, warmthFromAfar, type WarmthFromAfar, buildWorldClimateSteps, gridOf, climateRecordFromPlanet, type FinerMaps, type WorldClimate } from '../../../makers/land/climate';
import type { V3 } from '../../../core/light/sunlight';
import { wet, type Planet } from './record';
import { crustOf, smoothAt, ventsNear, volcano, type Crust } from './ground/crust';
import { balance, settle, type Basins, type Nodes } from './sea/basins';

/** Cells across a face for the water's ways, and for the air. */
export const N = 192, A = 48;
const NODES = (n: number) => 6 * (n + 1) * (n + 1);
const place = (n: number, i: number): V3 => { const w = n + 1, f = Math.floor(i / (w * w)), r = i - f * w * w; return direction(f, 2 * (r % w) / n - 1, 2 * Math.floor(r / w) / n - 1); };

/** Bilinear between the nodes of one face. */
export function readAt(t: Float32Array, n: number, d: V3): number {
  const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!), f = 2 * a + Number(d[a]! < 0), w = n + 1;
  const u = (d[(a + 1) % 3]! / m + 1) * n / 2, v = (d[(a + 2) % 3]! / m + 1) * n / 2, i = Math.min(Math.floor(u), n - 1), j = Math.min(Math.floor(v), n - 1), p = u - i, q = v - j, o = (f * w + j) * w + i;
  return (t[o]! * (1 - p) + t[o + 1]! * p) * (1 - q) + (t[o + w]! * (1 - p) + t[o + w + 1]! * p) * q;
}

const warped = (d: V3, f: number, a: number, s: number): V3 => {
  const q = scale(d, f), o: V3 = [0, 0, 0];
  for (let k = 0; k < 3; k++) o[k] = noise(q[0] + 31 * k, q[1] - 17 * k, q[2], s + k) + 0.5 * noise(2 * q[0], 2 * q[1] + 11 * k, 2 * q[2], s + 7 + k);
  return unit(add(d, scale(o, a)));
};
const sum = (d: V3, f: number, n: number, H: number, s: number) => { let v = 0; for (let k = 0, a = 1; k < n; k++, a *= 2 ** -H, f *= 2.03) v += a * noise(d[0] * f, d[1] * f, d[2] * f, s + 13 * k); return v; };

/** Degrees into a land of this outline, or out of it: less than nought. */
function inland(o: NonNullable<Planet['outlines']>[number], lat: number, lon: number): number {
  let near = Infinity, inside = false; const wide = Math.max(0.05, Math.cos(lat * Math.PI / 180));
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [a, b] = o[i]!, [c, d] = o[j]!, x = (b - lon) * wide, y = a - lat, u = (d - b) * wide, v = c - a, k = clamp(-(x * u + y * v) / (u * u + v * v || 1), 0, 1); near = Math.min(near, Math.hypot(x + k * u, y + k * v));
    if (a > lat !== c > lat && lon < (d - b) * (lat - a) / (c - a) + b) inside = !inside;
  }
  return inside ? near : -near;
}
/** Unscaled: how far a place is from being sea, in rms; where ranges stand; how rough the ground is. The shore is taken where the wanted share lies below. */
export interface Large { land: number; range: number; rough: number }
export function large(p: Planet, d: V3): Large {
  const w = warped(d, 1.7, 0.2, p.seed), s = p.seed;
  // Plates: ranges run where two slow fields change sign, as belts and not as spots.
  const belt = Math.abs(sum(w, 1.5, 3, 0.9, s + 200)), young = smooth(0.42, 0.02, belt) * smooth(-0.9, 0.5, noise(d[0] * 2.3, d[1] * 2.3, d[2] * 2.3, s + 230)), old = smooth(0.25, 0, Math.abs(sum(w, 2.6, 2, 0.9, s + 260))) * 0.35;
  const range = Math.max(young, old);
  if (p.outlines) {
    // Known lands: the shore frays as much as dinosaurs/impact.py had it (a step 1.05 degrees soft, and a tenth of a rough field), and the land rises and the sea falls away from it.
    const lat = Math.asin(clamp(d[2], -1, 1)) * 180 / Math.PI, lon = Math.atan2(d[1], d[0]) * 180 / Math.PI, deg = Math.max(...p.outlines.map(o => inland(o, lat, lon)));
    return { land: 0.95 * Math.tanh(0.4 * deg) + 0.16 * sum(d, 1.9, 7, 0.72, s + 100) + 0.1 * range * smooth(0, 2, deg), range: range * smooth(-1, 3, deg), rough: sat(0.25 + 0.9 * range) };
  }
  // Old wide plates first, then their ragged edges; ranges add a little land and island arcs, and do not make it.
  return { land: 1.0 * sum(w, 0.85, 1, 1, s + 90) + 0.62 * sum(w, 1.9, 7, 0.85, s + 100) + 0.22 * range, range, rough: sat(0.25 + 0.9 * range + 0.18 * noise(d[0] * 9, d[1] * 9, d[2] * 9, s + 270)) };
}
/** Height of the large forms, m: shelf, slope and deep floor under the sea; plains, uplands and the feet of ranges over it. */
export function broad(l: Large, shore: number, p: Planet): number {
  const x = l.land - shore, up = 9.81 / p.gravity;
  if (x > 0) return up * (900 * x ** 1.35 + 1700 * l.range ** 1.6 * smooth(0, 0.35, x));
  const deep = -x;
  return -(150 * smooth(0, 0.16, deep) + 3900 * smooth(0.12, 0.6, deep) + 1300 * smooth(0.6, 1.8, deep)) * Math.min(up, 1.6) + 900 * l.range * smooth(0.2, 0.5, deep);
}

export function shape(c: Crust, p: Planet, d: V3): { h: number; range: number; rough: number } {
  const h = smoothAt(c.h, c.n, d, readAt), range = sat(smoothAt(c.range, c.n, d, readAt)), land = smooth(-1500, -100, h);
  // source: makers/land/geology/core/src/globe.rs Struct::base, height by 0.8 power of wavelength
  let wave = 0; for (const [l, k] of [[150, 0], [71, 1], [34, 2]] as const) wave += (l / 220) ** .8 * noise(d[0] * 6371 / l, d[1] * 6371 / l, d[2] * 6371 / l, p.seed + 640 + k);
  return { h: h + wave * (210 - 148 * land + 300 * range * land), range, rough: sat(.22 + .9 * range + .18 * noise(d[0] * 9, d[1] * 9, d[2] * 9, p.seed + 270)) };
}

/** One reach of a river: from node to node; ends in the grid's places, unit vectors; levels, m; m3 a second. */
export const REACH = 10;
export interface Globe {
  shore: number;
  /** Nodes of the air's grid: mean warmth at sea level, K; rain, m a year; cloud: share under heaped, layered and high cloud; mean wind, m/s east and north. */
  warmth: Float32Array; rain: Float32Array; heaps: Float32Array; decks: Float32Array; high: Float32Array; east: Float32Array; north: Float32Array;
  /** Vapour in the air over what it could hold; K that currents make the sea warmer than its latitude. */
  moist: Float32Array; flows: Float32Array;
  /** Share of land within some 190 km: 0 far out, 1 far inland; nothing where there is no sea. */
  inland: Float32Array;
  /** REACH numbers a reach: from (3), to (3), level at both, flow at both. */
  rivers: Float32Array;
  /** Places of lakes: unit vector, radius in m, level, depth. */
  lakes: Float32Array;
  /** Rivers and lakes by the cell of a grid of B across a face: where each cell's list starts, and the lists; lakes count from the end of the rivers. */
  start: Uint32Array; list: Uint32Array;
  crust?: Crust; basins?: Basins;
  seasonal: WorldClimate;
  ms: number;
}
export const B = 64;
export const finerClimate = (g: Globe, d: V3): FinerMaps => ({ seaLevelKelvin: readAt(g.warmth, A, d), annualRainMYr: readAt(g.rain, A, d) });

const afar = new WeakMap<Planet, WarmthFromAfar>();
function bandsOf(p: Planet): WarmthFromAfar {
  const had = afar.get(p);
  if (had) return had;
  const made = warmthFromAfar(climateRecordFromPlanet(p, 6.371e6, { lapseKM: lapse(p), hasWater: wet(p) }), p.warmth);
  afar.set(p, made);
  return made;
}
export const level = (p: Planet, sin: number): number => warmthAcross(bandsOf(p), sin);
/** Sine of the star's height over a place of a world that keeps one face to it: it stands over the first axis (orbit.ts `turnOf`), give or take some degrees on an oval orbit. */
const starUp = (d: V3) => d[0];
/** Share of daylight that leaves can live by: none on the side of such a world that never sees its star; on every other, all of it. */
export const daylight = (p: Planet, d: V3): number => p.still ? smooth(-0.03, 0.1, starUp(d)) : 1;
export const levelAt = (p: Planet, d: V3): number => level(p, p.still ? starUp(d) : d[2]);
/** Warmth at sea level in even shares of the surface, `u` from 0 to 1: for means over a whole world. */
export const levelOver = (p: Planet, u: number): number => level(p, p.still ? 2 * u - 1 : u);
/** K lost for each metre up: less in air heavy with vapour. */
export const lapse = (p: Planet) => 0.0065 * p.gravity / 9.81 * (p.gases.h2 ? 0.3 : 1);
export const cellEdge = (p: Planet) => clamp(30 * (86164 / p.day) ** -0.4, 14, 80) * Math.PI / 180;

export const eastOf = (d: V3): V3 => { const l = Math.hypot(d[0], d[1]); return l > 1e-6 ? [-d[1] / l, d[0] / l, 0] : [0, 1, 0]; };

export function globe(p: Planet, radiusM: number): Globe { return atOnce(globeSteps(p, radiusM)); }

export function* globeSteps(p: Planet, radiusM: number): Generator<void, Globe> {
  if (p.tectonics) return yield* crustedSteps(p, radiusM);
  const t0 = performance.now(), n1 = NODES(N), h = new Float32Array(n1), dirs = new Float32Array(3 * n1), all = new Float32Array(n1), parts: Large[] = new Array(n1);
  for (let i = 0; i < n1; i++) {
    const d = place(N, i), l = large(p, d);
    parts[i] = l; all[i] = l.land;
    dirs[3 * i] = d[0]; dirs[3 * i + 1] = d[1]; dirs[3 * i + 2] = d[2];
    if ((i + 1) % (NODES(N) / 6) === 0) yield;
  }
  // The wanted share of the surface lies below the shore. The nodes crowd at the corners by at most 5: each counts by its own area.
  const by = Array.from({ length: Math.ceil(n1 / 7) }, (_, i) => i * 7).sort((a, b) => all[a]! - all[b]!), area = (i: number) => { const m = Math.max(Math.abs(dirs[3 * i]!), Math.abs(dirs[3 * i + 1]!), Math.abs(dirs[3 * i + 2]!)); return m * m * m; };
  const whole = by.reduce((a, i) => a + area(i), 0);
  let shore = p.outlines ? 0 : all[by[0]!]! - 1, run = 0;
  if (!p.outlines) for (const i of by) { run += area(i); if (run > p.water * whole) break; shore = all[i]!; }
  for (let i = 0; i < n1; i++) h[i] = broad(parts[i]!, shore, p);
  tape?.step('globe: plates and shore', { water: p.water, seed: p.seed }, { shore, height: h }, { kind: 'faces', side: N + 1, values: h.slice() });
  yield;
  const air = yield* climate(p, radiusM, h);
  tape?.step('globe: winds, warmth and rain', { pressure: p.pressure, day: p.day, tilt: p.tilt }, air);
  yield;
  const water = wet(p) && p.rivers !== false ? rivers(p, radiusM, h, dirs, air.rain, air.warmth) : { rivers: new Float32Array(0), lakes: new Float32Array(0) };
  tape?.step('globe: rivers and lakes', { rivers: p.rivers !== false }, water);
  return { shore, ...air, ...water, ...sorted(water.rivers, water.lakes, radiusM), ms: performance.now() - t0 };
}

function* crustedSteps(p: Planet, radiusM: number): Generator<void, Globe> {
  const t0 = performance.now();
  yield;
  const crust = crustOf(p, radiusM);
  yield;
  const n1 = NODES(N), h = new Float32Array(n1), dirs = new Float32Array(3 * n1), deep = new Float32Array(n1), cell = radiusM * Math.PI / 2 / N;
  for (let i = 0; i < n1; i++) {
    const d = place(N, i);
    dirs[3 * i] = d[0]; dirs[3 * i + 1] = d[1]; dirs[3 * i + 2] = d[2];
    h[i] = shape(crust, p, d).h;
    for (const v of ventsNear(crust, [d], cell)) h[i] = volcano(crust, v, d, radiusM, h[i]!, cell);
    deep[i] = readAt(crust.thickKm, crust.n, d);
    if ((i + 1) % (NODES(N) / 6) === 0) yield;
  }
  const around = nodes(dirs), basins = settle(h, deep, around);
  yield;
  const air = yield* climate(p, radiusM, h.map((x, i) => basins.shut[i] ? Math.max(x, 2) : x));
  yield;
  const water = wet(p) && p.rivers !== false ? rivers(p, radiusM, h, dirs, air.rain, air.warmth, basins, around) : { rivers: new Float32Array(0), lakes: new Float32Array(0) };
  return { shore: 0, ...air, ...water, ...sorted(water.rivers, water.lakes, radiusM), crust, basins, ms: performance.now() - t0 };
}

function* climate(p: Planet, radiusM: number, h: Float32Array) {
  const n = NODES(A), f = () => new Float32Array(n), warmth = f(), rain = f(), heaps = f(), decks = f(), high = f(), east = f(), north = f(), flows = f(), shores = f(), moist = f(), wetWorld = wet(p);
  const seasonal = yield* buildWorldClimateSteps(climateRecordFromPlanet(p, radiusM, { lapseKM: lapse(p), hasWater: wetWorld }), d => readAt(h, N, d), { n: 16 });
  const sol = seasonal.solution, grid = gridOf(sol.cellsAFace);
  for (let i = 0; i < n; i++) {
    const d = place(A, i), E = eastOf(d), M = cross(d, E);
    const dx = d[0], dy = d[1], dz = d[2];
    const e = grid.read(sol.meanWindEastMS, dx, dy, dz), v = grid.read(sol.meanWindNorthMS, dx, dy, dz);
    east[i] = e;
    north[i] = v;
    warmth[i] = grid.read(sol.meanSeaLevelK, dx, dy, dz);
    const rHum = sat(grid.read(sol.meanHumidity, dx, dy, dz));
    moist[i] = rHum;
    if (wetWorld) {
      let land = 0;
      for (let k = 0; k < 8; k++) land += smooth(-60, 60, readAt(h, N, unit(add(d, add(scale(E, 0.03 * Math.cos(k * Math.PI / 4)), scale(M, 0.03 * Math.sin(k * Math.PI / 4))))))) / 8;
      shores[i] = land;
      flows[i] = grid.read(sol.currentWarmingK, dx, dy, dz) * (1 - land);
      // source: sub-grid orographic windward lift and lee drying along the solved wind (Smith & Barstad 2004)
      const upwind = unit(add(d, add(scale(E, -0.0069 * e), scale(M, -0.0069 * v))));
      const hHere = Math.max(readAt(h, N, d), 0), hUp = Math.max(readAt(h, N, upwind), 0);
      const upSlope = clamp((hHere - hUp) / 700, -0.7, 0.9);
      const lee = 1 - 0.65 * sat(-upSlope), lift = Math.max(upSlope, 0);
      rain[i] = Math.max(0, grid.read(sol.annualRainMYr, dx, dy, dz) * Math.exp(0.95 * upSlope));
      heaps[i] = clamp((grid.read(sol.meanHeaps, dx, dy, dz) + 0.14 * lift * rHum) * lee, 0.01, 0.55);
      decks[i] = clamp((grid.read(sol.meanDecks, dx, dy, dz) + 0.40 * lift * rHum) * lee, 0, 0.88);
      high[i] = sat(grid.read(sol.meanHigh, dx, dy, dz));
    } else {
      high[i] = sat(grid.read(sol.meanHigh, dx, dy, dz));
    }
  }
  return { warmth, rain, heaps, decks, high, east, north, moist, flows, inland: shores, seasonal };
}

function nodes(dirs: Float32Array): Nodes & { dir(i: number): V3 } {
  const w = N + 1, n = dirs.length / 3, same = new Int32Array(n);
  const nodeOf = (d: V3): number => { const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!), f = 2 * a + Number(d[a]! < 0); return (f * w + Math.round((d[(a + 2) % 3]! / m + 1) * N / 2)) * w + Math.round((d[(a + 1) % 3]! / m + 1) * N / 2); };
  const dir = (i: number): V3 => [dirs[3 * i]!, dirs[3 * i + 1]!, dirs[3 * i + 2]!];
  for (let i = 0; i < n; i++) { const x = i % w, y = Math.floor(i / w) % w; same[i] = x && y && x < N && y < N ? i : nodeOf(dir(i)); }
  const near = (i: number): number[] => {
    const x = i % w, y = Math.floor(i / w) % w, f = Math.floor(i / (w * w)), out: number[] = [];
    for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (a || b) {
      const X = x + a, Y = y + b, j = X >= 0 && Y >= 0 && X <= N && Y <= N ? same[(f * w + Y) * w + X]! : nodeOf(direction(f, 2 * X / N - 1, 2 * Y / N - 1)), k = same[j]!;
      if (k !== i && !out.includes(k)) out.push(k);
    }
    return out;
  };
  return { same, near, dir };
}

/** Every land node finds its way out by a flood from the sea inward (Barnes and others 2014); its rain runs down that way. */
function rivers(p: Planet, radiusM: number, h: Float32Array, dirs: Float32Array, rain: Float32Array, warmth: Float32Array, basins?: Basins, around = nodes(dirs)): { rivers: Float32Array; lakes: Float32Array } {
  const n = h.length, { same, near, dir } = around, sea = (i: number) => h[i]! <= 0 && !basins?.shut[i], to = new Int32Array(n).fill(-1), fill = new Float32Array(n), seen = new Uint8Array(n), order: number[] = [];
  const heap: number[] = [], less = (a: number, b: number) => fill[a]! < fill[b]! || fill[a] === fill[b] && a < b;
  const push = (i: number) => { let k = heap.push(i) - 1; while (k) { const u = k - 1 >> 1; if (!less(i, heap[u]!)) break; heap[k] = heap[u]!; k = u; } heap[k] = i; };
  const pop = (): number => { const top = heap[0]!, last = heap.pop()!; if (heap.length) { let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && less(heap[c + 1]!, heap[c]!)) c++; if (!less(heap[c]!, last)) break; heap[k] = heap[c]!; k = c; } heap[k] = last; } return top; };
  // Smaller hills than the nodes show steer the water as well.
  const ground = (i: number) => { const d = dir(i); return h[i]! + (h[i]! > 0 ? 160 * noise(d[0] * 40, d[1] * 40, d[2] * 40, p.seed + 500) : 0); };
  const step = basins ? (i: number) => 0.05 * Math.exp(4.6 * hash4(i, 5, 0, p.seed) / 2 ** 32) : () => 0.4;
  for (let i = 0; i < n; i++) if (same[i] === i && sea(i)) { seen[i] = 1; fill[i] = 0; if (near(i).some(j => !sea(j))) push(i); }
  while (heap.length) {
    const i = pop(); if (!sea(i)) order.push(i);
    for (const j of near(i)) if (!seen[j]) { seen[j] = 1; to[j] = i; fill[j] = Math.max(ground(j), fill[i]! + step(j)); push(j); }
  }
  const flow = new Float64Array(n), runs = new Float64Array(n), keeps = new Float64Array(n), lacks = new Float64Array(n), cell = radiusM * Math.PI / 2 / N, out: number[] = [], lakes: number[] = [], jit = (i: number): V3 => {
    // Off the nodes, so that no way runs along the grid.
    const d = dir(i), E = eastOf(d), M = cross(d, E), a = 2 * Math.PI * hash4(i, 1, 0, p.seed) / 2 ** 32, r = 0.36 * cell / radiusM * Math.sqrt(hash4(i, 2, 0, p.seed) / 2 ** 32);
    return unit(add(d, add(scale(E, r * Math.cos(a)), scale(M, r * Math.sin(a)))));
  };
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k]!, d = dir(i), T = readAt(warmth, A, d) - lapse(p) * h[i]!, R = readAt(rain, A, d), take = 1.0 * Math.exp(0.07 * clamp(T - 288, -60, 25)), m = Math.max(Math.abs(d[0]), Math.abs(d[1]), Math.abs(d[2]));
    // What the air does not take back runs off (Budyko's curve, Turc's form), and a river through a desert loses water.
    const off = R - R / Math.sqrt(0.9 + (R / take) ** 2), loss = 0.02 * Math.max(take - R, 0);
    flow[i]! += runs[i] = Math.max(off, 0) * cell * cell * 1.62 * m * m * m / 3.156e7; keeps[i] = 1 - loss; lacks[i] = Math.max(take - R, 0) * cell * cell * 1.62 * m * m * m / 3.156e7;
    if (to[i]! >= 0) flow[to[i]!]! += flow[i]! * (1 - loss);
  }
  const LEAST = 60, under = basins && balance(basins, around, { h, ground, fill, to, flow, order, needs: i => lacks[i]!, runs, keeps, sea, step });
  // The steepest course of a river into or out of each node. A lake is level and its river is not: on a steep course only a small one can lie, or it would end in a wall.
  const course = new Float32Array(n); for (const i of order) { const j = to[i]!; if (flow[i]! < LEAST || j < 0) continue; const fall = Math.max(fill[i]! - Math.max(fill[j]!, 0), 0) / cell; course[i] = Math.max(course[i]!, fall); course[j] = Math.max(course[j]!, fall); }
  for (const i of order) {
    const j = to[i]!; if (flow[i]! < LEAST || j < 0 || under?.[i] === 1) continue;
    out.push(...jit(i), ...jit(j), fill[i]!, !sea(j) ? fill[j]! : 0, flow[i]!, Math.max(flow[j]!, flow[i]!));
    // A lake where the land dips below its way out, and now and then where ice or a fault dug one.
    const dip = fill[i]! - h[i]!, luck = hash4(i, 3, 0, p.seed) / 2 ** 32, cool = readAt(warmth, A, dir(i)) - lapse(p) * h[i]!;
    if (h[i]! > 0 && !basins?.at[i] && fill[i]! > 6 && (dip > 260 || luck < (cool < 280 ? 0.16 : 0.05))) lakes.push(...jit(i), Math.min(cell * (0.07 + 0.2 * (hash4(i, 4, 0, p.seed) / 2 ** 32) ** 2), 25 / Math.max(course[i]!, 1e-6)), fill[i]!, 25 + 0.25 * Math.min(Math.max(dip, 0), 800));
  }
  return { rivers: Float32Array.from(out), lakes: Float32Array.from(lakes) };
}
export const LAKE = 6;

/** Lists by cells, so that a page finds what is near it. */
function sorted(rivers: Float32Array, lakes: Float32Array, radiusM: number): { start: Uint32Array; list: Uint32Array } {
  const cells: number[][] = Array.from({ length: 6 * B * B }, () => []), R = rivers.length / REACH, L = lakes.length / LAKE;
  const put = (d: V3, id: number) => { const c = cells[cellOf(d)]!; if (c[c.length - 1] !== id && !c.includes(id)) c.push(id); };
  const E = 1 / B;
  const about = (d: V3, r: number, id: number) => { const e = eastOf(d), m = cross(d, e), k = Math.ceil(r / E); for (let a = -k; a <= k; a++) for (let b = -k; b <= k; b++) put(unit(add(d, add(scale(e, a * r / k), scale(m, b * r / k)))), id); };
  for (let i = 0; i < R; i++) { const o = i * REACH, a: V3 = [rivers[o]!, rivers[o + 1]!, rivers[o + 2]!], b: V3 = [rivers[o + 3]!, rivers[o + 4]!, rivers[o + 5]!]; for (let k = 0; k <= 4; k++) about(unit(add(scale(a, 1 - k / 4), scale(b, k / 4))), VALLEY_M / radiusM, i); }
  for (let i = 0; i < L; i++) { const o = i * LAKE; about([lakes[o]!, lakes[o + 1]!, lakes[o + 2]!], lakeReachM(lakes[o + 3]!) / radiusM, R + i); }
  const start = new Uint32Array(cells.length + 1), list: number[] = [];
  cells.forEach((c, k) => { start[k] = list.length; list.push(...c); });
  start[cells.length] = list.length;
  return { start, list: Uint32Array.from(list) };
}
/** How far from its river a valley reaches at most, with the river's own windings, m. */
export const VALLEY_M = 42000;
/** How far from its middle a lake of this radius may still shape the ground, m: its ragged edge, its banks (livingSheet) and the waves that bend the place. Every sheet must know all lakes in this reach, or two side by side disagree on their seam. */
export const lakeReachM = (r: number) => 2.6 * r + 14000;
export function cellOf(d: V3): number {
  const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!), f = 2 * a + Number(d[a]! < 0), q = (v: number) => Math.min(B - 1, Math.floor((v / m + 1) * B / 2));
  return (f * B + q(d[(a + 2) % 3]!)) * B + q(d[(a + 1) % 3]!);
}
void dot; void mix; void slope;
