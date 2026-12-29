/**
 * Pages of ground with water on it: plains, ranges, valleys with their rivers, lakes, beaches, snow and leaves. The same sheets and
 * substances as the dry world's (kinds/planet/land/relief.ts), which hands over to this when its land knows a planet. Every value depends on its place only.
 */
import { CELLS, direction, nodeAt, texelM } from '../../../core/cube';
import { tape } from '../../../core/tape';
import { add, clamp, dot, fbm, len, lost, mix, noise, ridges, sat, scale, shown, smooth, unit } from '../../../makers/land/noise';
import type { Sheet } from '../land/relief';
import type { V3 } from '../../../core/sunlight';
import { daylight, A, LAKE, N, REACH, VALLEY_M, lakeReachM, B, broad, cellOf, globe, lapse, large, readAt, shape, type Globe } from './globe';
import { smoothAt, ventsNear, volcano } from './crust';
import type { Planet } from './record';

/** What a planet's ground is made from, for all its pages. */
export interface Living { planet: Planet; radiusM: number; globe: Globe; /** Its plants stand on it (kinds/planet/land/relief.ts `grows`): then open growth is as pale from the air as it is from its foot. */ grown?: boolean }
const made = new Map<string, Globe>();
export const heldGlobes = () => made as ReadonlyMap<string, Globe>;
/** The slow map of a planet, made here if it is not yet (1.5 s): workers do so. The last two are kept. */
export function globeOf(p: Planet, radiusM: number): Globe {
  const k = keyOf(p, radiusM), g = made.get(k) ?? globe(p, radiusM);
  hold(k, g);
  return g;
}
export const keyOf = (p: Planet, radiusM: number) => JSON.stringify([radiusM, p.seed, p.gravity, p.water, p.warmth, p.pressure, p.gases, p.day, p.tilt, p.sky, p.giant, p.rivers, ...p.solution ? [p.solution.saltGKg] : [], ...p.outlines ? [p.outlines] : [], ...p.tectonics ? [p.tectonics] : [], ...p.still ? ['still'] : []]);
export function hold(k: string, g: Globe): void { made.delete(k); made.set(k, g); if (made.size > 2) made.delete(made.keys().next().value!); }
export const held = (p: Planet, radiusM: number): Globe | undefined => made.get(keyOf(p, radiusM));
const without = new Set<string>();
/** Its map cannot be made: nobody need wait for it. */
export const giveUp = (k: string) => { without.add(k); };
/** On the page: this ground's map is still being made, once, by the living planet's worker (living.ts). Its heights are not known until then. */
export const waitsForMap = (land: { planet?: Planet }, radiusM: number) => !!land.planet && !land.planet.giant && typeof Worker !== 'undefined' && !held(land.planet, radiusM) && !without.has(keyOf(land.planet, radiusM));
/** The map for a worker that makes something on this ground, under its name: handed over once, before its first job there (takeMap). */
export interface MapNote { map: string; globe: Globe }
export function mapNote(land: { planet?: Planet }, radiusM: number): MapNote | null { const globe = land.planet && held(land.planet, radiusM); return globe ? { map: keyOf(land.planet!, radiusM), globe } : null; }
export const takeMap = (n: MapNote) => hold(n.map, n.globe);

/** Beyond the sheet of kinds/planet/land/relief.ts: share of the surface under fresh water and its depth in one number (0 to 0.5: share; to 1: depth, root of it over 60 m), warmth at sea level, rain. */
export interface LivingSheet extends Sheet { water: Float32Array; warm: Float32Array; rain: Float32Array; damp: Float32Array }
export const DEEP_M = 60;
/** Rise a metre of the steepest side between two waters. */
const SLOPE = 0.6;

const F = 5, COARSE = 8;   // land, range, roughness, warmth, rain
const cubic = (t: number) => [((-0.5 * t + 1) * t - 0.5) * t, (1.5 * t - 2.5) * t * t + 1, ((-1.5 * t + 2) * t + 0.5) * t, (0.5 * t - 0.5) * t * t];
function fields(w: Living, d: V3, o: Float64Array, i: number): void {
  // Rain is read a little beside the place, by waves of some 300 km: the straight sides of the coarse map's cells do not show.
  const c = w.globe.crust, own = c && shape(c, w.planet, d);
  const l = own ? { land: own.h + smoothAt(w.globe.basins!.lift, N, d, readAt), range: own.range, rough: own.rough } : large(w.planet, d);
  const s = w.planet.seed + 540, n = (k: number) => 0.014 * noise(d[0] * 21, d[1] * 21, d[2] * 21, s + k) + 0.007 * noise(d[0] * 55, d[1] * 55, d[2] * 55, s + 3 + k), beside = unit([d[0] + n(0), d[1] + n(1), d[2] + n(2)]);
  o[i] = l.land; o[i + 1] = l.range; o[i + 2] = l.rough; o[i + 3] = readAt(w.globe.warmth, A, d); o[i + 4] = readAt(w.globe.rain, A, beside);
}

interface Reach { a: V3; ab: V3; l2: number; za: number; zb: number; qa: number; qb: number }
interface Lake { c: V3; r: number; z: number; deep: number; seed: number }
/** Half the width and the depth of a river, m, by its flow (Leopold and Maddock 1953). */
const half = (q: number) => 2.4 * Math.sqrt(q), depth = (q: number) => 0.33 * q ** 0.38;

export function livingSheet(w: Living, face: number, level: number, x0: number, y0: number, nx: number, ny: number): LivingSheet {
  const { sheet, fill, record } = livingPlaces(w, face, level, x0, y0, nx, ny);
  for (let i = 0; i < nx * ny; i++) fill(i);
  record();
  return sheet;
}

export function livingPlaces(w: Living, face: number, level: number, x0: number, y0: number, nx: number, ny: number): { sheet: LivingSheet; fill(i: number): void; record(): void } {
  const n = nx * ny, R = w.radiusM, p = w.planet, s = p.seed, texel = texelM(R, level), at = (x: number, y: number) => direction(face, nodeAt(level, x), nodeAt(level, y)), none = () => new Float32Array(n), up = Math.min(9.81 / p.gravity, 2);
  const out: LivingSheet = { x0, y0, nx, ny, h: new Float64Array(n), lost: none(), age: none(), fresh: none(), held: none(), wake: none(), rubble: none(), m: new Float64Array(n * 6), water: none(), warm: none(), rain: none(), damp: none() };
  const m = new Float64Array(n * F);
  let smoothed: ((x: number, y: number, o: number) => void) | undefined;
  if (texel * CELLS <= R / 60) {
    const gx = Math.floor(x0 / COARSE) - 1, gy = Math.floor(y0 / COARSE) - 1, kx = Math.floor((x0 + nx - 1) / COARSE) + 3 - gx, ky = Math.floor((y0 + ny - 1) / COARSE) + 3 - gy, g = new Float64Array(kx * ky * F), made = new Uint8Array(kx * ky);
    smoothed = (x, y, o) => {
      const X = (x0 + x) / COARSE, Y = (y0 + y) / COARSE, a = Math.floor(X), b = Math.floor(Y), wx = cubic(X - a), wy = cubic(Y - b);
      for (let q = 0; q < 4; q++) for (let c = 0; c < 4; c++) {
        const z = wx[c]! * wy[q]!, u = a - gx + c - 1, v = b - gy + q - 1, node = v * kx + u;
        if (!made[node]) { made[node] = 1; fields(w, at((gx + u) * COARSE, (gy + v) * COARSE), g, node * F); }
        for (let k = 0; k < F; k++) m[o + k]! += z * g[node * F + k]!;
      }
    };
  }
  // The height after each stage, while the recorder runs.
  const plates = tape && new Float64Array(n), ranged = tape && new Float64Array(n), watered = tape && new Float64Array(n);
  const { reaches, lakes } = near(w, at, x0, y0, nx, ny, texel), at_ = new Float64Array(3 * (reaches.length + lakes.length));
  const crust = w.globe.crust, basins = w.globe.basins, fires = crust ? ventsNear(crust, net(at, x0, y0, nx, ny), texel) : [], low = crust ? 40 : 90;
  const fill = (i: number) => {
    const x = i % nx, y = (i - x) / nx, o = i * F;
    if (smoothed) smoothed(x, y, o); else fields(w, at(x0 + x, y0 + y), m, o);
    const d = at(x0 + x, y0 + y), q = scale(d, R), range = sat(m[o + 1]!), rough = sat(m[o + 2]!), base = crust ? m[o]! : broad({ land: m[o]!, range, rough }, w.globe.shore, p);
    lost.v = 0;
    // Ranges are cut deep and hills are low; the sea floor is smoother. All fade towards the shore, where the finest of it draws the coast.
    const land = smooth(-250, 500, base), high = up * mix(low, 2300 * range ** 1.3 + 260 * rough, land) * smooth(-3500, 200, base + 400) + low / 3;
    let h = base + ridges(q, 34000, 0.72 * high, 0.79, texel, s + 600, 14) + (crust ? 0 : 0.35 * high) + fbm(q, 21000, 0.09 * high + 26, 0.8, texel, s + 640, 90) + fbm(q, 60, 0.28 * (0.3 + rough), 0.85, texel, s + 670, 0.02);
    if (plates) { plates[i] = base; ranged![i] = h; }
    for (const v of fires) h = volcano(crust!, v, d, R, h, texel);
    // Hollows of low land near the shore may be lagoons; farther in, sand and mud have filled them.
    if (h < 1 && base > 0) h = mix(h, 8 - 0.02 * h, smooth(0, 45, base));
    let water = 0, damp = 0;
    if (reaches.length || lakes.length) {
      // Rivers wind: the place is moved by waves of the sizes that bends have, and the straight reaches read there.
      let b = q;
      for (const [l, a, k] of [[31000, 3600, 0], [8300, 1300, 5], [2300, 380, 10], [610, 90, 15]] as const) { const c = shown(l, texel) * a; if (c > 0) b = add(b, [c * noise(q[0] / l, q[1] / l, q[2] / l, s + 700 + k), c * noise(q[0] / l, q[1] / l, q[2] / l, s + 701 + k), c * noise(q[0] / l, q[1] / l, q[2] / l, s + 702 + k)]); }
      let bed = 0, bank = -Infinity;
      // Ground and water may rise from the lowest water near by as a mountainside does, and no steeper. The water of a river or lake that would stand over that is not there, and its bank ends in that side: two
      // waters of unlike level side by side, each with a bank of its own, made a wall between them.
      let cap = Infinity; const nR = reaches.length, nL = lakes.length;
      // Back onto the sphere: the bends lift and sink the place too, and a river some 20 m wide was then hundreds of metres off, so that only its valley was left.
      b = scale(unit(b), R);
      // A reach runs over the ground, not straight through it: 77 km long, its middle would lie 118 m deep.
      for (let k = 0; k < nR; k++) { const e = reaches[k]!, t = sat(dot(add(b, scale(e.a, -1)), e.ab) / e.l2), W = half(e.qa + (e.qb - e.qa) * t); at_[3 * k] = t; at_[3 * k + 1] = len(add(b, scale(unit(add(e.a, scale(e.ab, t))), -R))); at_[3 * k + 2] = W; cap = Math.min(cap, e.za + (e.zb - e.za) * t + 1.6 + SLOPE * Math.max(at_[3 * k + 1]! - W, 0)); }
      // The ragged edge is read at the place itself: at the bent one, bends and edge stretched one another and the shore leapt 400 m in a texel.
      for (let k = 0; k < nL; k++) { const e = lakes[k]!, far = len(add(b, scale(e.c, -1))), edge = e.r * (1 + 0.22 * noise(q[0] / e.r / 0.8, q[1] / e.r / 0.8, q[2] / e.r / 0.8, e.seed)), o = 3 * (nR + k); at_[o] = far; at_[o + 1] = edge; cap = Math.min(cap, e.z + 1.6 + SLOPE * Math.max(far - edge, 0)); }
      // Where two waters cover a place the lower one has it: nothing hangs over it.
      const pour = (code: number, z: number) => { if (z > cap || water > 0 && z > bed + 3 || code < 0.02 || water > 0 && Math.abs(z - bed) <= 3 && code <= water) return; water = code; bed = z; };
      for (let k = 0; k < nR; k++) {
        const e = reaches[k]!, t = at_[3 * k]!, far = at_[3 * k + 1]!, W = at_[3 * k + 2]!, flow = e.qa + (e.qb - e.qa) * t, z = e.za + (e.zb - e.za) * t, off = far - W;
        if (off > VALLEY_M) continue;
        // The valley: a flat floor that floods made, then sides that steepen; and banks where the land lay below the river.
        const plain = 260 + 5 * W, side = Math.max(off - plain, 0) / 1500, floor = z + 1.6 + 0.0022 * Math.max(off, 0) + 190 * side ** 1.35;
        h = Math.min(h, floor + 0.12 * Math.max(Math.min(h - floor, 200), 0));
        bank = Math.max(bank, z + 1.2 - 0.004 * Math.max(off, 0) - 0.3 * Math.max(off - 350 - 2 * W, 0));
        damp = Math.max(damp, sat(1 - Math.max(off, 0) / (300 + 6 * W)));
        // The share of a texel that the river takes; seen in whole texels, its depth.
        const share = sat((W - far) / texel + 0.5) * Math.min(1, 2 * W / texel);
        if (share > 0) { const deep = depth(flow) * Math.max(1 - (far / W) ** 2, 0), code = share < 0.999 ? 0.5 * share : 0.5 + 0.5 * Math.sqrt(sat(deep / DEEP_M)); pour(code, z); }
      }
      for (let k = 0; k < nL; k++) {
        const e = lakes[k]!, far = at_[3 * (nR + k)]!, edge = at_[3 * (nR + k) + 1]!, off = far - edge;
        if (off > 1.2 * e.r + 6500) continue;
        // On the very edge too, where a texel is half water: the land that was there, far over or under the lake, would stand in it as a wall.
        const out_ = Math.max(off, 0); h = Math.min(h, e.z + 2 + 0.05 * out_ + 6e-5 * out_ * out_); const down = Math.max(out_ - 0.15 * e.r - 200, 0);
        // Down to the sea from any lake before its reach ends.
        bank = Math.max(bank, e.z + 1.5 - 0.004 * out_ - 0.3 * down - 1.5e-4 * down * down); if (off > 0) damp = Math.max(damp, sat(1 - off / 900));
        const share = sat(0.5 - off / texel) * Math.min(1, 2 * edge / texel);
        if (share > 0) { const deep = e.deep * (1 - (Math.min(far / edge, 1)) ** 2.5), code = share < 0.999 ? 0.5 * share : 0.5 + 0.5 * Math.sqrt(sat(deep / DEEP_M)); pour(code, e.z); }
      }
      h = Math.min(Math.max(h, bank), cap);
      // Rivers end at the sea: what lies lower is its business.
      if (water > 0) { if (bed <= 0.5 && h < 0.5) water = 0; else h = mix(h, bed, Math.min(1, 2 * water)); }
    }
    const shut = basins ? basins.at[nodeNear(d)]! : 0, stands = shut ? basins!.level[shut]! : -1;
    if (stands > 0 && h < stands) { water = 0.5 + 0.5 * Math.sqrt(sat((stands - h) / DEEP_M)); h = stands; }
    else if (shut && water === 0) { damp = Math.max(damp, stands > 0 ? sat(1 - (h - stands) / 12) : 0); if (h < 1) h = Math.max(1 + 0.02 * h, 0.6); }
    if (watered) watered[i] = h;
    // A flat shore: sand lies where waves reach.
    if (Math.abs(h) < 40 && water === 0) h = h < 0 ? h * (0.35 + 0.65 * smooth(0, 40, -h)) : h * (0.3 + 0.7 * smooth(0, 40, h));
    out.h[i] = h; out.lost[i] = lost.v; out.water[i] = water; out.warm[i] = m[o + 3]!; out.rain[i] = Math.max(m[o + 4]!, 0); out.damp[i] = damp; out.rubble[i] = 0.4 * range; out.age[i] = 1;
  };
  const record = () => {
    if (tape) {
      const rough = (values: Float64Array) => ({ kind: 'height' as const, width: nx, height: ny, values });
      tape.step('plates', { seed: p.seed, shore: w.globe.shore }, { height: plates }, rough(plates!));
      tape.step('wear: ranges, hills and coast', { texelM: texel }, { height: ranged }, rough(ranged!));
      tape.step('water: rivers and lakes', { reaches: reaches.length, lakes: lakes.length }, { height: watered, water: out.water }, rough(watered!));
      tape.step('flat shore', undefined, { height: out.h }, rough(out.h.slice()));
    }
  };
  return { sheet: out, fill, record };
}

const nodeNear = (d: V3): number => { const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!), k = N + 1; return ((2 * a + Number(d[a]! < 0)) * k + Math.round((d[(a + 2) % 3]! / m + 1) * N / 2)) * k + Math.round((d[(a + 1) % 3]! / m + 1) * N / 2); };
function* net(at: (x: number, y: number) => V3, x0: number, y0: number, nx: number, ny: number): Iterable<V3> { const k = Math.max(2, Math.ceil(len(add(at(x0, y0), scale(at(x0 + nx, y0 + ny), -1))) * B)); for (let b = 0; b <= k; b++) for (let a = 0; a <= k; a++) yield at(x0 + a * (nx - 1) / k, y0 + b * (ny - 1) / k); }

function near(w: Living, at: (x: number, y: number) => V3, x0: number, y0: number, nx: number, ny: number, texel: number): { reaches: Reach[]; lakes: Lake[] } {
  const g = w.globe, R = w.radiusM, ids = new Set<number>(), k = Math.max(2, Math.ceil(len(add(at(x0, y0), scale(at(x0 + nx, y0 + ny), -1))) * B)), reaches: Reach[] = [], lakes: Lake[] = [], count = g.rivers.length / REACH;
  if (!g.list.length) return { reaches, lakes };
  for (let b = 0; b <= k; b++) for (let a = 0; a <= k; a++) { const c = cellOf(at(x0 + a * (nx - 1) / k, y0 + b * (ny - 1) / k)); for (let i = g.start[c]!; i < g.start[c + 1]!; i++) ids.add(g.list[i]!); }
  const mid = scale(at(x0 + (nx - 1) / 2, y0 + (ny - 1) / 2), R), reach = Math.max(...[[0, 0], [nx - 1, 0], [0, ny - 1], [nx - 1, ny - 1]].map(([a, b]) => len(add(scale(at(x0 + a!, y0 + b!), R), scale(mid, -1)))));
  // From space only the great rivers have a texel to show in; their valleys go with them. By the texel of the level, which all sheets of it share: by the size a sheet
  // happens to have on the ball, one had a lake and the next had not.
  for (const id of [...ids].sort((a, b) => a - b)) if (id < count) {
    const o = id * REACH, r = g.rivers, a = scale([r[o]!, r[o + 1]!, r[o + 2]!], R), b = scale([r[o + 3]!, r[o + 4]!, r[o + 5]!], R), ab = add(b, scale(a, -1)), l2 = Math.max(dot(ab, ab), 1), t = sat(dot(add(mid, scale(a, -1)), ab) / l2);
    if (half(r[o + 9]!) < 0.03 * texel || len(add(mid, scale(add(a, scale(ab, t)), -1))) > reach + 16000 + 12 * half(r[o + 9]!)) continue;
    reaches.push({ a, ab, l2, za: r[o + 6]!, zb: r[o + 7]!, qa: r[o + 8]!, qb: r[o + 9]! });
  } else {
    const o = (id - count) * LAKE, l = g.lakes, c = scale([l[o]!, l[o + 1]!, l[o + 2]!], R);
    if (l[o + 3]! > 0.2 * texel && len(add(mid, scale(c, -1))) < reach + lakeReachM(l[o + 3]!)) lakes.push({ c, r: l[o + 3]!, z: l[o + 4]!, deep: l[o + 5]!, seed: w.planet.seed + 720 + (id - count) % 977 });
  }
  return { reaches, lakes };
}

/** Rows of spectra.ts: the dry world's six and what grows and falls on a wet one. */
export const LIVE = ['basalt', 'sandstone', 'dust', 'stained soil', 'dark sand', 'shale', 'leaves', 'snow'] as const;
export interface LivingMatter { share: Float64Array; loose: number; cover: [number, number, number, number]; wet?: number; water?: number }

/** Water the air could take back, m a year: doubles every 10 K (planet-climate, makers/land/history/conditions.ts). */
export const takes = (T: number) => 1.0 * Math.exp(0.07 * clamp(T - 288, -60, 25));
/** Shares of leaves (closed wood and grass) and of snow over the year, by warmth, rain over what the air takes, and slope. */
export function grows(T: number, moist: number, tan: number, alive: boolean): { wood: number; grass: number; snow: number } {
  const steep = smooth(1.15, 0.55, tan), warm = smooth(269, 279, T), snow = smooth(271, 263, T) * smooth(1.6, 0.8, tan) * smooth(0.02, 0.3, moist + 0.2);
  if (!alive) return { wood: 0, grass: 0, snow };
  return { wood: warm * smooth(272, 280, T) * smooth(0.45, 1.1, moist) * steep, grass: warm * smooth(0.12, 0.55, moist) * steep, snow };
}

/** What grows and lies at a place, over the slopes there are in the texel: warmth, K; rain, m a year; water the ground gives over what the air takes; shares of closed wood, grass, snow and bare rock. */
export interface Growing { T: number; R: number; moist: number; damp: number; tan: number; wood: number; grass: number; snow: number; rock: number; /** How far the wood is broken by glades here, 0 to 1. */ whole: number }
export function growing(w: Living, d: V3, s: LivingSheet, i: number, rise: V3, texel: number): Growing {
  const p = w.planet, h = s.h[i]!, seed = p.seed, n = (f: number, k: number) => noise(d[0] * f, d[1] * f, d[2] * f, seed + k), tan = len(rise), q = scale(d, w.radiusM), alive = (p.gases.o2 ?? 0) > 0.02;
  const fine = (l: number, k: number) => shown(l, texel) * noise(q[0] / l, q[1] / l, q[2] / l, seed + k);
  const T = s.warm[i]! - lapse(p) * Math.max(h, 0) + 1.6 * n(60, 800) + 1.2 * fine(1900, 801), R = s.rain[i]! * Math.exp(0.22 * n(35, 802) + 0.2 * fine(5200, 803)), damp = s.damp[i]!, moist = R / takes(T) + 0.8 * damp + 0.15 * fine(420, 804);
  const spread = Math.sqrt(s.lost[i]! / 2 + 0.0016);
  let wood = 0, grass = 0, snow = 0, rock = 0;
  for (const [t, k] of [[tan, 0.5], [Math.abs(tan - 1.2 * spread), 0.25], [tan + 1.2 * spread, 0.25]] as const) { const g = grows(T, moist, t, alive); wood += k * g.wood; grass += k * g.grass; snow += k * g.snow; rock += k * smooth(0.55, 1.05, t); }
  const whole = sat(0.92 + 0.35 * fine(900, 805) + 0.3 * fine(170, 806));
  if (p.still) { const day = daylight(p, d); wood *= day; grass *= day; }
  return { T, R, moist, damp, tan, wood: wood * whole, grass: grass * sat(0.8 + 0.3 * fine(260, 807)), snow, rock, whole };
}

export function livingMatter(w: Living, d: V3, s: LivingSheet, i: number, rise: V3, texel: number, out: LivingMatter): void {
  const p = w.planet, h = s.h[i]!, seed = p.seed, n = (f: number, k: number) => noise(d[0] * f, d[1] * f, d[2] * f, seed + k), q = scale(d, w.radiusM);
  const fine = (l: number, k: number) => shown(l, texel) * noise(q[0] / l, q[1] / l, q[2] / l, seed + k);
  // Over the slopes there are in the texel, as the dry world's ground has them.
  const { moist, damp, tan, wood, grass, snow, rock } = growing(w, d, s, i, rise, texel);
  const beach = h > -400 && h < 5 ? smooth(5, 2.2, h) * smooth(0.16, 0.05, tan) : 0, dry = smooth(0.42, 0.1, moist), o = out.share;
  o.fill(0);
  let left = 1;
  const take = (k: number, v: number) => { const x = left * sat(v); o[k]! += x; left -= x; };
  take(7, snow); take(1, 0.85 * beach);
  const bare = left * rock * 0.85, kind = sat(0.5 + 0.7 * n(6, 808)); o[0]! += bare * kind * 0.8; o[5]! += bare * (1 - kind); o[1]! += bare * kind * 0.2; left -= bare;
  take(6, 0.93 * wood);
  // Grass shows its soil between; where it is dry it is straw, of the brightness of sand.
  const g = left * Math.max(grass, wood), green = 0.84 * (1 - 0.72 * dry), straw = 0.55 * (1 - green); const pale = w.grown ? 0.22 * green * (g - Math.min(g, left * wood)) * smooth(900, 90, texel) : 0; o[6]! += green * g - pale; o[1]! += straw * g + pale; o[3]! += (1 - green - straw) * g; left -= g;
  const sand = dry * sat(0.45 + 0.6 * n(11, 809) + 0.35 * fine(14000, 810)); o[1]! += left * (0.2 + 0.38 * sand); o[5]! += left * (0.05 + 0.12 * sand); o[2]! += left * 0.45 * dry * (1 - 0.6 * sand); left -= left * (0.25 + 0.5 * sand) + left * 0.45 * dry * (1 - 0.6 * sand); o[3]! += Math.max(left, 0) * 0.8; o[4]! += Math.max(left, 0) * 0.2;
  const all = o.reduce((a, b) => a + b, 0); for (let k = 0; k < o.length; k++) o[k]! /= all;
  out.loose = sat(1 - rock);
  const k = clamp(0.02 + 0.25 * rock + 0.1 * s.rubble[i]! * (1 - wood), 0.002, 0.4) * (1 - 0.9 * snow), over = (D: number) => k * Math.exp(-(1.79 + 0.152 / k) * D);
  out.cover = [over(2), over(0.5) - over(2), over(0.125) - over(0.5), k - over(0.125)];
  out.water = s.water[i]!;
  // Soaked by the river, the swash and yesterday's rain.
  out.wet = sat(Math.max(0.35 * smooth(0.6, 1.8, moist), damp, h > -300 && h < 1.4 ? 1 : 0));
}
