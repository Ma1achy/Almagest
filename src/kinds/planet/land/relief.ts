/**
 * The shape of a dry, cratered world, Mars-like, and what its ground is made of: closed functions of place, texel and seed
 * (shapes from cloud/planet-land-2, planet-surfaces/worlds.ts and height.ts). Nothing here needs a liquid or ice.
 */
import { stoneShares } from '../../../engine/strewn';
import { CELLS, direction, faceOf, nodeAt, texelM } from '../../../core/cube';
import { REACH, basins, exposure, gather, impactsNear, type Crater, type CraterLaw, type Ground } from './craters';
import { add, clamp, cross, dot, fbm, hash4, len, mix, noise, sat, scale, shown, smooth, unit } from '../../../makers/land/noise';
import { composer, type Coverage, type GroundCauses } from '../../../makers/land/surface';
import { causesOf, type Forcing } from './causes';
import type { Substance } from './spectra';
import { lies, weathered, type Weathered } from './weathered';
import { globeLevel } from '../../../makers/alien/globe';
import { broaden, lieOf, type Lie, type PlacedLand } from './placed';
import { FIRST, insideOf, type Inside } from './inside';
import { showsStrewn, strew, type Strewn } from './strewn';
import type { V3 } from '../../../core/sunlight';
import { sortOf, madeList, madeWorld, painted, type MadeKind, type MadeWorld } from './made';
import { madeHeights } from './made-page';
import type { Planet } from '../living/record';
import { LIVE, globeOf, livingMatter, livingSheet, type Living, type LivingSheet } from '../living/relief';

/** What a sphere's land is made from; everything else follows. */
export interface Land { seed: number; forcing?: Forcing; gravity: number; oldestGyr: number; /** The world's seed in the chain (core/chain.ts), from which its swells, volcanoes and rift come. Left out: those of the first dry world. */ inside?: number; /** Drawn with the grain of its soils close by (close.ts), as every world is whose ground no maker laid by hand (kinds/planet/living/record.ts `landOf`, system.ts). Off when left out: then neither shader nor pages know of it. */ close?: boolean; /** Wet or under thick air: kinds/planet/living/relief.ts makes the ground. */ planet?: Planet; /** A piece of land made by hand, somewhere on it. */ place?: PlacedLand; /** One of the old made worlds, by its own makers (made.ts): height, soils, light law. Its record says seed, gravity and age. */ made?: MadeKind; /** The old ground close by, all over it: whose causes are this world's (strewn.ts). */ strewn?: Strewn; /** What its planet's maps call for grows all over it (makers/flora/sites/grown.ts). */ grown?: boolean; /** An imagined thing: a magnetic field, over the Earth's, that holds up pieces of ore-bearing land (src/makers/ground/isles). Left out: none floats. */ floats?: number }
/** Whether what its maps call for grows all over it. A place made by hand has its land to itself, and what lies round it stays as its picture had it. */
export const grows = (land: Pick<Land, 'grown' | 'place'> | undefined): boolean => !!land?.grown && !land.place;
export interface World extends Omit<Land, 'made' | 'inside'> { causes: GroundCauses; record?: Coverage; inside: Inside; made?: MadeWorld; /** Where `place` lies, and its level, m. */ placed?: { lie: Lie; level: number }; radiusM: number; law: CraterLaw; low: V3; basins: Crater[]; weathered: Weathered; living?: Living }
export function world(land: Land, radiusM: number, record?: Coverage): World {
  const kind = land.made && sortOf(land.made);
  const rock = kind === 'ice' ? 'ice' : kind === 'moon' ? 'regolith' : kind === 'lava' || kind === 'io' || kind === 'magma' ? 'crust' : 'basalt';
  const causes = causesOf(land, rock), base = { ...land, radiusM, causes, record };
  if (land.made) {
    const made = madeWorld(land.made, radiusM, land.seed);
    return { ...base, made: { ...made, causes, record } } as unknown as World;
  }
  if (land.planet) return settled({ ...base, living: { planet: land.planet, radiusM, causes, record, globe: globeOf(land.planet, radiusM), ...grows(land) && { grown: true } } } as unknown as World);
  // source: planet-surfaces/worlds.ts, airless impacts and the dry world's atmospheric cutoff.
  const windy = causes.pressurePa >= 50;
  const law: CraterLaw = { g: land.gravity, mars: windy, wear: windy ? 2 : 1, dmin: windy ? 6 : 0 };
  if (causes.climate.wetPast > 0) law.wet = [exposure(3.55), exposure(3.75)];
  const inside = land.inside === undefined ? FIRST : insideOf(land.inside, land.gravity);
  // What digs the widest basins ran out early, on every body we know: none is younger than 3.7 billion years.
  const wide = basins(radiusM, exposure(land.oldestGyr), law, land.seed + 900).filter(k => k.R < 2e5 || k.n1 > exposure(3.7));
  return settled({ ...base, made: undefined, law, inside, low: inside.low, basins: wide, weathered: weathered(causes.climate) });
}
/** With the place made by hand, if there is one. */
function settled(w: World): World {
  // The place stands as high as the land round its middle, taken over some hundred metres.
  if (w.place) { const lie = lieOf(w.place, direction), { radiusM } = w; w.placed = { lie, level: w.place.level ?? (w.place.alien && globeLevel(w.place.alien.id)) ?? groundHeight(w, Math.max(0, Math.round(Math.log2(texelM(radiusM, 0) / 100))))(lie.mid) }; }
  return w;
}
/** Bounds of the height, m: the shell in which a ray looks for the ground. */
export const TOP_M = 23000, BOTTOM_M = -12000;

/** What varies over tens of km and more. */
const M = { h: 0, relief: 1, age: 2, sand: 3, rift: 4, low: 5 }, FIELDS = 6;

const warp = (d: V3, f: number, a: number, s: number): V3 => {
  const q = scale(d, f), o: V3 = [0, 0, 0];
  for (let i = 0, k = 1; i < 3; i++, k *= 2) {
    o[0] += noise(q[0] * k, q[1] * k, q[2] * k, s + i) / k;
    o[1] += noise(q[0] * k + 31, q[1] * k, q[2] * k, s + 7 + i) / k;
    o[2] += noise(q[0] * k, q[1] * k + 17, q[2] * k, s + 13 + i) / k;
  }
  return unit(add(d, scale(o, a)));
};

function macro(w: World, d: V3, o: Float64Array, i: number): void {
  const s = w.seed, n = (f: number, seed: number) => noise(d[0] * f, d[1] * f, d[2] * f, s + seed);
  const low = smooth(0.03, 0.17, dot(warp(d, 2.2, 0.16, s), w.low) - 0.12);           // old highlands and young lowlands
  let h = mix(1800, -3900, low) + mix(500, 180, low) * fbm(d, 0.7, 1, 0.8, 0.02, s + 5, 0.01);
  let age = exposure(mix(w.oldestGyr, Math.max(0, w.oldestGyr - 0.6), low)), relief = mix(0.35, 0.05, low);
  let bulge = 0;
  for (const v of w.inside.swells) { const b = Math.exp(-((Math.acos(clamp(dot(d, v.at), -1, 1)) / v.wide) ** 2)); h += v.high * b; bulge = Math.max(bulge, b); }
  age = mix(age, exposure(Math.min(w.oldestGyr, 2.6)), smooth(0.25, 0.7, bulge)); relief *= 1 - 0.8 * smooth(0.2, 0.7, bulge);
  for (const v of w.inside.shields) {
    const t = Math.acos(clamp(dot(d, v.at), -1, 1)) / v.radius * (1 + 0.05 * n(20, 33));
    if (t > 1.25) continue;
    // The foot runs out into the plain: no edge in the height.
    const up = 0.5 * (1 - t + Math.sqrt((1 - t) ** 2 + 0.006)) * smooth(1.25, 1.05, t), cone = v.height * up ** 0.85, pit = v.height * (0.13 * smooth(0.17, 0.13, t) + 0.04 * smooth(0.09, 0.07, t));
    h += Math.min(cone, v.height * 0.86 ** 0.85) - pit; age = mix(age, exposure(Math.min(w.oldestGyr, 0.6)), smooth(1.2 + 0.15 * n(14, 34), 0.8, t)); relief *= smooth(0.9, 1.2, t);
  }
  // A great rift, running away from the swell along a gentle arc.
  let cut = 0; const r = w.inside.rift;
  if (r) {
    const along = Math.atan2(dot(d, r.ahead), dot(d, r.from)), off = Math.asin(clamp(dot(d, r.pole), -1, 1)) + 0.016 * n(9, 55) + 0.008 * n(23, 56);
    const half = r.wide * smooth(r.begins, r.begins + 0.25, along) * smooth(r.ends, r.closes, along) * (1 + 0.45 * noise(along * 9, 0.5, 0.5, s + 57));
    cut = half > 0.001 ? smooth(half + 0.0035, half - 0.0055, Math.abs(off) + 0.0032 * n(90, 65) + 0.0016 * Math.abs(n(260, 66))) : 0;
    h -= r.deep * cut * smooth(r.begins, r.begins + 0.3, along); age = mix(age, exposure(Math.min(w.oldestGyr, 0.7)), cut);
    relief = Math.max(relief, 0.55 * smooth(0, 0.2, cut) * smooth(1, 0.7, cut));
  }
  o[i] = h; o[i + M.relief] = relief; o[i + M.age] = age; o[i + M.rift] = cut; o[i + M.low] = low;
  o[i + M.sand] = 0.9 * smooth(0.75, 1.9, 0.6 * n(9, 59) + 0.6 * n(34, 60) + 0.4 * n(110, 61) + 0.28 * n(330, 62) + 1.2 * cut);
}

/** Catmull-Rom weights. */
const cubic = (t: number) => [((-0.5 * t + 1) * t - 0.5) * t, (1.5 * t - 2.5) * t * t + 1, ((-1.5 * t + 2) * t + 0.5) * t, (0.5 * t - 0.5) * t * t];

/** Values on a rectangle of nodes of one level of a face. Every one depends on its own place only, not on the rectangle. */
export interface Sheet {
  x0: number; y0: number; nx: number; ny: number;
  h: Float64Array;
  /** Variance of the slopes too small for the texel; exposure of the ground; fresh rock thrown out; the fields of `macro`. */
  lost: Float32Array; age: Float32Array; fresh: Float32Array; m: Float64Array;
  /** Sand held on crater floors; shelter or sweep behind craters, both 0 to 1. */
  held: Float32Array; wake: Float32Array;
  /** Broken rock about craters, 0 to 1. */
  rubble: Float32Array;
  surface?: Float32Array;
}
export { FIELDS, M };
export { natural } from './causes';

/** The way the wind blows over a long time and how steadily, 0 to 1: easterly near the equator, westerly beyond, bent by wide eddies. Nothing where it turns about. */
function wind(d: V3, seed: number): V3 {
  const e = cross([0, 0, 1], d), n = cross(d, e), a = 0.7 * noise(d[0] * 1.9, d[1] * 1.9, d[2] * 1.9, seed + 70), b = 0.7 * noise(d[0] * 1.9, d[1] * 1.9, d[2] * 1.9, seed + 74);
  const v = add(scale(e, 1.5 * smooth(0.25, 0.6, Math.abs(d[2])) - 0.75 + 0.5 * a), scale(n, 0.35 * smooth(-0.2, 0.2, -d[2]) - 0.17 + 0.7 * b));
  return scale(v, 1 / Math.sqrt(dot(v, v) + 0.06));
}
/** Octaves drawn out along the wind, some four times as long as wide: what a wind leaves that blows over a long time. About unit variance at `l0`. */
function drawn(p: V3, to: V3, l0: number, H: number, texel: number, seed: number, lmin: number): number {
  let s = 0;
  for (let o = 0, l = l0, a = 1; l >= lmin; o++, l /= 2, a *= 2 ** -H) {
    const w = shown(l, texel);
    if (w <= 0) break;
    let v = 0;
    for (let k = -2; k <= 2; k++) v += noise((p[0] + 0.7 * k * l * to[0]) / l + 0.37 * o, (p[1] + 0.7 * k * l * to[1]) / l + 0.71 * o, (p[2] + 0.7 * k * l * to[2]) / l, seed + o * 131);
    s += w * a * v / 2.8;
  }
  return s;
}
/** Streaks behind craters reach this many radii. Smaller craters than this (m) have none worth a search. */
const WAKE = 9, WAKES = 8000;

const BLOCK = 9, COARSE = 8;
export function sheet(w: World, face: number, level: number, x0: number, y0: number, nx: number, ny: number): Sheet {
  const s = wild(w, face, level, x0, y0, nx, ny);
  if (w.strewn && showsStrewn(w.radiusM, level)) strew(w.strewn, w.seed, w.radiusM, nx * ny, i => direction(face, nodeAt(level, x0 + i % nx), nodeAt(level, y0 + Math.floor(i / nx))), s.h);
  if (w.placed) broaden(w.place!, w.placed.lie, w.placed.level, w.radiusM, nx * ny, i => direction(face, nodeAt(level, x0 + i % nx), nodeAt(level, y0 + Math.floor(i / nx))), s.h, (s as Partial<LivingSheet>).water);
  return s;
}
/** Without what was put there by hand. */
function wild(w: World, face: number, level: number, x0: number, y0: number, nx: number, ny: number): Sheet {
  if (w.made) return madeHeights(w.made, face, level, x0, y0, nx, ny);
  if (w.living) return livingSheet(w.living, face, level, x0, y0, nx, ny);
  const n = nx * ny, out: Sheet = { x0, y0, nx, ny, h: new Float64Array(n), lost: new Float32Array(n), age: new Float32Array(n), fresh: new Float32Array(n), held: new Float32Array(n), wake: new Float32Array(n), rubble: new Float32Array(n), m: new Float64Array(n * FIELDS) };
  const R = w.radiusM, texel = texelM(R, level), at = (x: number, y: number) => direction(face, nodeAt(level, x), nodeAt(level, y));
  // What is smooth is read with cubics between every eighth node of the face, so that all rectangles read the same ones.
  if (texel * CELLS > R / 160) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) macro(w, at(x0 + x, y0 + y), out.m, (y * nx + x) * FIELDS);
  else {
    const gx = Math.floor(x0 / COARSE) - 1, gy = Math.floor(y0 / COARSE) - 1, kx = Math.floor((x0 + nx - 1) / COARSE) + 3 - gx, ky = Math.floor((y0 + ny - 1) / COARSE) + 3 - gy, g = new Float64Array(kx * ky * FIELDS);
    for (let y = 0; y < ky; y++) for (let x = 0; x < kx; x++) macro(w, at((gx + x) * COARSE, (gy + y) * COARSE), g, (y * kx + x) * FIELDS);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const X = (x0 + x) / COARSE, Y = (y0 + y) / COARSE, a = Math.floor(X), b = Math.floor(Y), wx = cubic(X - a), wy = cubic(Y - b), o = (y * nx + x) * FIELDS;
      for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) {
        const z = wx[p]! * wy[q]!, i = ((b - gy + q - 1) * kx + a - gx + p - 1) * FIELDS;
        for (let k = 0; k < FIELDS; k++) out.m[o + k]! += z * g[i + k]!;
      }
      for (const k of [M.relief, M.age, M.sand, M.rift]) out.m[o + k] = Math.max(out.m[o + k]!, 0);
    }
  }
  const finish = composer(w.causes, texel, w.record);
  out.surface = new Float32Array(n * 2);
  const reach = (x: number, y: number, wx: number, wy: number) => {
    const c = scale(at(x + wx / 2, y + wy / 2), R);
    let r = 0;
    for (const [a, b] of [[0, 0], [wx, 0], [0, wy], [wx, wy]]) r = Math.max(r, len(add(scale(at(x + a!, y + b!), R), scale(c, -1))));
    return { c, r: 1.02 * r };
  };
  const all = reach(x0, y0, nx - 1, ny - 1), near = (k: Crater, c: V3, r: number) => len(add(k.c, scale(c, -1))) < r + REACH * k.R;
  const oldest = exposure(w.oldestGyr);
  const craters = impactsNear(all.c, all.r, R, oldest, w.law, w.seed, texel, w.basins);
  const tails: { k: Crater; to: V3; side: V3; long: number }[] = [], behind = w.basins.filter(k => k.R < 1.5e5);
  if (w.law.mars) gather(all.c, all.r, R, oldest, w.law, w.seed + 901, Math.max(WAKES, 4 * texel), behind, WAKE);
  for (const k of behind) if (w.law.mars && k.left > 0.2 && len(add(k.c, scale(all.c, -1))) < all.r + WAKE * k.R) {
    const c = unit(k.c), blows = wind(c, w.seed), to = unit(blows), u = hash4(k.id | 0, 1, 1, w.seed) / 2 ** 32;
    if (u < 0.55 * len(blows)) tails.push({ k, to, side: cross(c, to), long: 3 + (WAKE - 3) * u / 0.55 });
  }
  tails.sort((a, b) => b.k.R - a.k.R || a.k.id - b.k.id);
  for (let by = 0; by < ny; by += BLOCK) for (let bx = 0; bx < nx; bx += BLOCK) {
    const wx = Math.min(BLOCK, nx - bx), wy = Math.min(BLOCK, ny - by), c = reach(x0 + bx, y0 + by, wx - 1, wy - 1), some = craters.filter(k => near(k, c.c, c.r)), blown = tails.filter(t => len(add(t.k.c, scale(c.c, -1))) < c.r + WAKE * t.k.R);
    for (let y = by; y < by + wy; y++) for (let x = bx; x < bx + wx; x++) {
      const i = y * nx + x, o = i * FIELDS, d = at(x0 + x, y0 + y), p = scale(d, R), age = out.m[o + M.age]!, rough = out.m[o + M.relief]!;
      const g: Ground = { h: 0, n1: age, fresh: 0, rubble: 0, cover: [] };
      let clear = 1, dry = 1;
      for (const { k, to, side, long } of blown) {
        const q = scale(add(p, scale(k.c, -1)), 1 / k.R), s = dot(q, to), t = dot(q, side), r = Math.hypot(s, t);
        if (Math.abs(t) > 1.5 || s > long || s < -0.8) continue;
        const f = noise(s * 0.9, t * 3.1, k.ph, k.id | 0), edge = 0.85 * Math.sqrt(Math.max(1 - s / long, 0)) + 0.1 * f;
        // The tail: as wide as the rim, frayed, and thinner with the way.
        if (s > 0 && s < long && r > 0.9) clear *= 1 - smooth(edge + 0.3, edge - 0.3, Math.abs(t) + 0.16 * noise(s * 1.3, t * 7, k.ph, (k.id | 0) + 1)) * (1 - s / long) ** 0.8 * smooth(0.9, 1.2, r);
        // Sand that fell in gathers against the wall it is blown to.
        if (k.R > 7000 && r < 0.75) dry *= 1 - smooth(0.42, 0.34, Math.hypot(s - 0.22, t) + 0.06 * noise(s * 6, t * 6, k.ph, (k.id | 0) + 2) + 0.05 * f);
      }
      out.wake[i] = 1 - clear; out.held[i] = 1 - dry;
      const point = finish({
        up: d, pM: p, rise: [0, 0, 0], heightM: out.m[o]!, solid: 1, runoff: 0, dry: 1,
        impacts: { nearby: some, law: w.law, ground: g }, reliefM: 700 * Math.max(rough, .03),
        sand: w.law.mars ? sat(out.m[o + M.sand]! + out.held[i]!) : 0, layers: sat(out.m[o + M.low]! + out.m[o + M.rift]!),
        bare: sat(rough), broken: 0,
      });
      out.age[i] = g.n1; out.fresh[i] = sat(g.fresh);
      out.h[i] = point.heightM; out.rubble[i] = point.broken;
      out.surface[2 * i] = point.sand; out.surface[2 * i + 1] = point.bare;
      out.lost[i] = point.lostSlope!;
    }
  }
  return out;
}

/** Height of the ground over the sphere, m, towards `d`: the planes of the finest pages. The last cell is kept, a new one takes some 2 ms. */
export function groundHeight(w: World, level: number): (d: V3) => number {
  const n = CELLS / 2 * 2 ** level, last = [-1, -1, -1];
  let h: Float64Array;
  return d => {
    const { face, u, v } = faceOf(d), x = (u + 1) * n, y = (v + 1) * n, i = Math.min(Math.floor(x), 2 * n - 1), j = Math.min(Math.floor(y), 2 * n - 1), a = x - i, b = y - j;
    if (face !== last[0] || i !== last[1] || j !== last[2]) { h = sheet(w, face, level, i, j, 2, 2).h; last.splice(0, 3, face, i, j); }
    return (h[0]! * (1 - a) + h[1]! * a) * (1 - b) + (h[2]! * (1 - a) + h[3]! * a) * b;
  };
}

/** Substances of this world, by row of spectra.ts. */
export const DRY = ['basalt', 'sandstone', 'dust', 'stained soil', 'dark sand', 'shale'] as const;
/** The rows a ground's shares are in. */
export const listOf = (land: { planet?: Planet; made?: MadeKind | MadeWorld }): readonly Substance[] => land.made && !painted(land.made) ? madeList(land.made) : land.planet || land.made ? LIVE : DRY;
export interface Matter { share: Float64Array; loose: number; cover: [number, number, number, number]; /** Of living ground: soaked, 0 to 1; fresh water, as LivingSheet has it. */ wet?: number; water?: number }
const LIES = new Float64Array(4);
/** Share of a normal distribution below x. */
const below = (x: number) => 1 / (1 + Math.exp(-1.7 * x));

/** What lies at a place, from where it is in space, which way and how steeply the ground rises there and what has happened to it. */
export function matter(w: World, d: V3, s: Sheet, i: number, rise: V3, texel: number, out: Matter): void {
  if (w.living) return livingMatter(w.living, d, s as LivingSheet, i, rise, texel, out);
  const o = i * FIELDS, m = s.m, h = s.h[i]!, seed = w.seed, n = (f: number, k: number) => noise(d[0] * f, d[1] * f, d[2] * f, seed + k), p = scale(d, w.radiusM), tan = len(rise), blows = wind(d, seed), rubble = s.rubble[i]!;
  // Rock shows where the ground is steeper than dust can lie, 30 degrees or so: the share of the slopes in the texel that are.
  const spread = Math.sqrt(s.lost[i]! / 2 + 0.0016), wall = below((tan - 0.5) / spread), rift = m[o + M.rift]!, low = m[o + M.low]!, fresh = 0.75 * s.fresh[i]!;
  // Beds, by their height in the pile and not by plan: folded a little, of uneven thickness. Too thin to see, they are a mean.
  const pile = h + 420 * n(14, 41) + 90 * n(90, 42), bed = (thick: number, k: number) => shown(2 * thick, texel * Math.max(tan, 0.02)) * noise(0.5, 0.5, pile / thick, seed + k);
  const laid = sat(0.25 + 0.5 * smooth(0.02, 0.35, rift) + 0.25 * smooth(0.5, 1.5, n(5, 43)) + 0.3 * low - 0.25), hard = sat(0.5 + 0.35 * bed(900, 44) + 0.3 * bed(210, 45) + 0.25 * bed(38, 46));
  // Sand goes where the wide circulation sends it, drawn out along the wind, into low ground and against walls; it does not climb them.
  // Behind a crater it is the other way round: shelter on swept land, sand blown out of the crater on dusty land.
  const local = clamp((h - m[o]!) / 1200, -1, 1), still = 0.75 * n(1.7, 47) + 0.45 * n(4.1, 48) + 0.45 + 0.8 * smooth(2500, 6000, h) - 0.3 * low + 0.5 * drawn(p, blows, 700e3, 0.55, texel, seed + 50, 300) + 0.6 * local;
  const calm = still - 1.1 * Math.tanh(still / 0.4) * s.wake[i]!, climbs = smooth(0.55, 0.3, tan), much = 0.1 * Math.exp(-1.9 * calm) + 0.5 * m[o + M.sand]! * rift + 0.6 * s.held[i]!, supply = climbs * much / (1 + 0.8 * much);
  // What the history of such ground leaves (weathered.ts), over the slopes there are in the texel.
  LIES.fill(0);
  for (const [t, q] of [[tan, 0.5], [Math.abs(tan - 1.2 * spread), 0.25], [tan + 1.2 * spread, 0.25]] as const) { lies(w.weathered, 0, t, supply, h, q * (1 - laid), LIES); lies(w.weathered, 1, t, supply, h, q * laid, LIES); }
  const [rock, coat, moving] = LIES as unknown as [number, number, number], bare = Math.max(rock, fresh, 0.3 * rubble, s.surface![2 * i + 1]!), rest = (1 - bare) / Math.max(1 - rock, 1e-6);
  // Dust does not lie evenly: thicker in hollows and on slopes away from the wind, thin on slopes against it and between blocks.
  const veil = clamp(1 + 0.22 * n(5.3, 49) + 0.12 * n(26, 73) - 0.25 * local - 1.6 * clamp(dot(rise, blows), -0.25, 0.35) - 0.45 * rubble, 0.15, 1.45), dust = Math.min(coat * veil, 1 - moving - rock) * rest, sand = moving * rest, soil = Math.max(1 - bare - dust - sand, 0);
  const old = sat(0.55 + 0.4 * n(3.3, 51) + 0.2 * n(21, 52)) * smooth(1e-4, 4e-3, s.age[i]!);
  const q = out.share;
  q[0] = bare * (1 - laid);
  q[1] = bare * laid * hard;
  q[2] = dust;
  q[3] = soil * old + 0.1 * bare * laid;
  q[4] = sand + soil * (1 - old);
  q[5] = 0.9 * bare * laid * (1 - hard);
  const drift = s.surface![2 * i]!;
  const total = q.reduce((sum, v) => sum + Math.max(0, v), 0);
  for (let j = 0; j < q.length; j++) q[j] = (1 - drift) * Math.max(0, q[j]!) / total;
  q[4]! += drift;
  out.loose = sat(1 - bare * (1 - drift));
  // Counts from landers, Golombek and Rapp 1997: ground under rocks wider than D is k exp(-(1.79 + 0.152 / k) D). k grows about young craters and under walls.
  const k = clamp(0.045 * Math.exp(0.5 * n(40, 53)) * (1 - 0.8 * dust) * (1 - 0.9 * sand) + 0.37 * fresh + 0.12 * rubble + 0.2 * wall * (1 - wall) * 4, 0.002, 0.4);
  out.cover = stoneShares(k * (1 - drift));
}

export { steep, groundSample } from './sampling';
