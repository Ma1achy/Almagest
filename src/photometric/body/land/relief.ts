/**
 * The shape of a dry, cratered world, Mars-like, and what its ground is made of: closed functions of place, texel and seed
 * (shapes from cloud/planet-land-2, planet-surfaces/worlds.ts and height.ts). Nothing here needs a liquid or ice.
 */
import { CELLS, direction, faceOf, nodeAt, texelM } from './cube';
import { REACH, basins, exposure, gather, lostCraterSlope, secondaries, stamp, type Crater, type CraterLaw, type Ground } from './craters';
import { draw } from '../../../core/chain';
import { add, clamp, cross, dot, fbm, hash4, len, lost, mix, noise, ridges, sat, scale, shown, smooth, unit } from './noise';
import type { Substance } from './spectra';
import { climateOf, lies, weathered, type Weathered } from './weathered';
import { globeLevel } from '../../../alien/globe';
import { broaden, lieOf, type Lie, type PlacedLand } from './placed';
import { showsStrewn, strew, type Strewn } from './strewn';
import type { V3 } from '../light';
import { madeList, madeWorld, painted, type MadeKind, type MadeWorld } from './made';
import { madeHeights } from './made-page';
import type { Planet } from '../living/record';
import { LIVE, globeOf, livingMatter, livingSheet, type Living, type LivingSheet } from '../living/relief';

/** What a sphere's land is made from; everything else follows. */
export interface Land { seed: number; gravity: number; oldestGyr: number; /** Drawn with the grain of its soils close by (close.ts). Off when left out: then neither shader nor pages know of it. */ close?: boolean; /** Wet or under thick air: living/relief.ts makes the ground. */ planet?: Planet; /** A piece of land made by hand, somewhere on it. */ place?: PlacedLand; /** Where a dry world has its bulge, shields and rift, and how many of them: laid out by this seed. Left out: as the Mars-like records have them. */ layout?: number; /** One of the old made worlds, by its own makers (made.ts): height, soils, light law. Its record says seed, gravity and age. */ made?: MadeKind; /** The old ground close by, all over it: whose causes are this world's (strewn.ts). */ strewn?: Strewn; /** An imagined thing: a magnetic field, over the Earth's, that holds up pieces of ore-bearing land (src/ground/isles). Left out: none floats. */ floats?: number }
export interface World extends Omit<Land, 'made' | 'layout'> { layout: Layout; made?: MadeWorld; /** Where `place` lies, and its level, m. */ placed?: { lie: Lie; level: number }; radiusM: number; law: CraterLaw; low: V3; basins: Crater[]; weathered: Weathered; living?: Living }
export function world(land: Land, radiusM: number): World {
  if (land.made) return { ...land, radiusM, made: madeWorld(land.made, radiusM, land.seed) } as unknown as World;
  if (land.planet) return settled({ ...land, radiusM, living: { planet: land.planet, radiusM, globe: globeOf(land.planet, radiusM) } } as unknown as World);
  const law: CraterLaw = { g: land.gravity, mars: true, wear: 2, dmin: 6, wet: [exposure(3.55), exposure(3.75)] };
  // What digs the widest basins ran out early, on every body we know: none is younger than 3.7 billion years.
  const wide = basins(radiusM, exposure(land.oldestGyr), law, land.seed + 900).filter(k => k.R < 2e5 || k.n1 > exposure(3.7));
  const layout = layoutOf(land, radiusM);
  return settled({ ...land, made: undefined, layout, radiusM, law, low: layout.low, basins: wide, weathered: weathered(climateOf(land)) });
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

/** Of a dry world: the way to its young lowlands and how high its bulge stands, m; its shields: way, height m, radius radians; its rift: middle of its beginning, pole, way ahead, how deep, m, and how long and wide over those of Mars. */
export interface Layout { low: V3; bulgeAt: V3; bulgeM: number; shields: readonly { at: V3; height: number; radius: number }[]; rift: { pole: V3; ahead: V3; deep: number; long: number; wide: number } }
/** What Mars has, for the records that are like it; or, from the seed, what a world of its size and pull can have: a small one cools early and has few and low ones, a strong pull keeps mountains low. */
export function layoutOf(land: Pick<Land, 'layout' | 'gravity'>, radiusM: number): Layout {
  if (land.layout === undefined) return MARS;
  const s = land.layout, u = (use: string, i = 0) => draw(s, `relief.${use}`, i), way = (use: string, i = 0): V3 => { const z = 2 * u(use, 2 * i) - 1, a = 2 * Math.PI * u(use, 2 * i + 1), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; };
  const heat = smooth(1.2e6, 3.6e6, radiusM), tall = clamp(3.71 / land.gravity, 0.15, 1.05) * (0.35 + 0.65 * heat), bulgeAt = way('bulge'), much = heat * smooth(0.25, 0.75, u('much')), e = unit(cross(Math.abs(bulgeAt[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], bulgeAt)), n = cross(bulgeAt, e), count = Math.floor(heat * (1 + 9 * u('count') ** 1.5) + 0.3);
  // Shields stand on and about the bulge; one in four by itself anywhere.
  const shields = Array.from({ length: count }, (_, i) => { const far = 0.12 + 0.62 * u('far', i), a = 2 * Math.PI * u('round', i), at = u('alone', i) < 0.25 ? way('lone', i) : unit(add(bulgeAt, add(scale(e, far * Math.cos(a)), scale(n, far * Math.sin(a))))), size = u('size', i); return { at, height: tall * (4000 + 12000 * size * size), radius: 0.045 + 0.05 * u('foot', i) * (0.5 + size) }; });
  const turn = 2 * Math.PI * u('rift'), to = add(scale(e, Math.cos(turn)), scale(n, Math.sin(turn))), pole = unit(cross(bulgeAt, unit(to)));
  return { low: way('low'), bulgeAt, bulgeM: 5600 * tall * much, shields, rift: { pole, ahead: unit(cross(pole, bulgeAt)), deep: 6800 * tall * much * smooth(0.35, 0.6, u('torn')), long: 0.6 + 0.8 * u('long'), wide: 0.5 + u('wide') } };
}
const bulgeAt = unit([-0.62, -0.75, 0.12]), east = unit(cross([0, 0, 1], bulgeAt)), north = cross(bulgeAt, east);
/** East and north of the bulge's middle, height (m), radius (radians). */
const SHIELDS = [[-0.46, 0.3, 15500, 0.088], [-0.05, -0.12, 11500, 0.062], [0.03, 0.05, 10500, 0.058], [0.12, 0.22, 11000, 0.064], [-0.1, 0.62, 5200, 0.12]]
  .map(([x, y, height, radius]) => ({ at: unit(add(bulgeAt, add(scale(east, x!), scale(north, y!)))), height: height!, radius: radius! }));
const riftPole = unit(cross(bulgeAt, unit(add(east, scale(north, -0.12))))), riftAhead = unit(cross(riftPole, bulgeAt));
const MARS: Layout = { low: unit([0.25, -0.1, 0.95]), bulgeAt, bulgeM: 5600, shields: SHIELDS, rift: { pole: riftPole, ahead: riftAhead, deep: 6800, long: 1, wide: 1 } };

function macro(w: World, d: V3, o: Float64Array, i: number): void {
  const s = w.seed, L = w.layout, n = (f: number, seed: number) => noise(d[0] * f, d[1] * f, d[2] * f, s + seed);
  const low = smooth(0.03, 0.17, dot(warp(d, 2.2, 0.16, s), w.low) - 0.12);           // old highlands and young lowlands
  let h = mix(1800, -3900, low) + mix(500, 180, low) * fbm(d, 0.7, 1, 0.8, 0.02, s + 5, 0.01);
  let age = exposure(mix(w.oldestGyr, w.oldestGyr - 0.6, low)), relief = mix(0.35, 0.05, low);
  const bulge = Math.exp(-((Math.acos(clamp(dot(d, L.bulgeAt), -1, 1)) / 0.62) ** 2)) * Math.min(1, L.bulgeM / 5600);
  h += (L.bulgeM > 5600 ? L.bulgeM : 5600) * bulge; age = mix(age, exposure(2.6), smooth(0.25, 0.7, bulge)); relief *= 1 - 0.8 * smooth(0.2, 0.7, bulge);
  for (const v of L.shields) {
    const t = Math.acos(clamp(dot(d, v.at), -1, 1)) / v.radius * (1 + 0.05 * n(20, 33));
    if (t > 1.25) continue;
    // The foot runs out into the plain: no edge in the height.
    const up = 0.5 * (1 - t + Math.sqrt((1 - t) ** 2 + 0.006)) * smooth(1.25, 1.05, t), cone = v.height * up ** 0.85, pit = v.height * (0.13 * smooth(0.17, 0.13, t) + 0.04 * smooth(0.09, 0.07, t));
    h += Math.min(cone, v.height * 0.86 ** 0.85) - pit; age = mix(age, exposure(0.6), smooth(1.2 + 0.15 * n(14, 34), 0.8, t)); relief *= smooth(0.9, 1.2, t);
  }
  // One great rift, running away from the bulge along a gentle arc.
  const along = Math.atan2(dot(d, L.rift.ahead), dot(d, L.bulgeAt)) / L.rift.long, off = Math.asin(clamp(dot(d, L.rift.pole), -1, 1)) + 0.016 * n(9, 55) + 0.008 * n(23, 56);
  const half = L.rift.deep < 300 ? 0 : 0.028 * L.rift.wide * smooth(0.3, 0.55, along) * smooth(1.32, 0.9, along) * (1 + 0.45 * noise(along * 9, 0.5, 0.5, s + 57));
  const cut = half > 0.001 ? smooth(half + 0.0035, half - 0.0055, Math.abs(off) + 0.0032 * n(90, 65) + 0.0016 * Math.abs(n(260, 66))) : 0;
  h -= L.rift.deep * cut * smooth(0.3, 0.6, along); age = mix(age, exposure(0.7), cut);
  relief = Math.max(relief, 0.55 * smooth(0, 0.2, cut) * smooth(1, 0.7, cut));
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
}
export { FIELDS, M };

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
  const reach = (x: number, y: number, wx: number, wy: number) => {
    const c = scale(at(x + wx / 2, y + wy / 2), R);
    let r = 0;
    for (const [a, b] of [[0, 0], [wx, 0], [0, wy], [wx, wy]]) r = Math.max(r, len(add(scale(at(x + a!, y + b!), R), scale(c, -1))));
    return { c, r: 1.02 * r };
  };
  const all = reach(x0, y0, nx - 1, ny - 1), near = (k: Crater, c: V3, r: number) => len(add(k.c, scale(c, -1))) < r + REACH * k.R;
  const craters = w.basins.filter(k => near(k, all.c, all.r)), oldest = exposure(w.oldestGyr);
  gather(all.c, all.r, R, oldest, w.law, w.seed + 901, 2 * texel, craters);
  for (const k of [...craters]) secondaries(k, w.law, R, all.c, all.r, 2 * texel, craters);
  // Largest first; equal ones by name, so that the order is the same whatever rectangle they were gathered for.
  craters.sort((a, b) => b.R - a.R || a.id - b.id);
  const tails: { k: Crater; to: V3; side: V3; long: number }[] = [], behind = w.basins.filter(k => k.R < 1.5e5);
  gather(all.c, all.r, R, oldest, w.law, w.seed + 901, Math.max(WAKES, 4 * texel), behind, WAKE);
  for (const k of behind) if (k.left > 0.2 && len(add(k.c, scale(all.c, -1))) < all.r + WAKE * k.R) {
    const c = unit(k.c), blows = wind(c, w.seed), to = unit(blows), u = hash4(k.id | 0, 1, 1, w.seed) / 2 ** 32;
    if (u < 0.55 * len(blows)) tails.push({ k, to, side: cross(c, to), long: 3 + (WAKE - 3) * u / 0.55 });
  }
  tails.sort((a, b) => b.k.R - a.k.R || a.k.id - b.k.id);
  for (let by = 0; by < ny; by += BLOCK) for (let bx = 0; bx < nx; bx += BLOCK) {
    const wx = Math.min(BLOCK, nx - bx), wy = Math.min(BLOCK, ny - by), c = reach(x0 + bx, y0 + by, wx - 1, wy - 1), some = craters.filter(k => near(k, c.c, c.r)), blown = tails.filter(t => len(add(t.k.c, scale(c.c, -1))) < c.r + WAKE * t.k.R);
    for (let y = by; y < by + wy; y++) for (let x = bx; x < bx + wx; x++) {
      const i = y * nx + x, o = i * FIELDS, d = at(x0 + x, y0 + y), p = scale(d, R), age = out.m[o + M.age]!, rough = out.m[o + M.relief]!;
      lost.v = 0;
      const g: Ground = { h: 0, n1: age, fresh: 0, rubble: 0, cover: [] };
      for (const k of some) {
        const a = p[0] - k.c[0], b = p[1] - k.c[1], e = p[2] - k.c[2], q = a * a + b * b + e * e;
        if (q < REACH * REACH * k.R * k.R) stamp(k, Math.sqrt(q), [a, b, e], texel, g, age);
      }
      out.h[i] = out.m[o]! + g.h + ridges(p, 48000, 700 * Math.max(rough, 0.03), 0.8, texel, w.seed + 100, 40) + fbm(p, 40, 0.5 * (0.35 + rough), 0.8, texel, w.seed + 130, 0.01);
      out.lost[i] = lost.v + lostCraterSlope(texel, g.n1, w.law);
      out.age[i] = g.n1; out.fresh[i] = sat(g.fresh); out.rubble[i] = g.rubble;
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
  const [rock, coat, moving] = LIES as unknown as [number, number, number], bare = Math.max(rock, fresh, 0.3 * rubble), rest = (1 - bare) / Math.max(1 - rock, 1e-6);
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
  out.loose = sat(1 - bare);
  // Counts from landers, Golombek and Rapp 1997: ground under rocks wider than D is k exp(-(1.79 + 0.152 / k) D). k grows about young craters and under walls.
  const k = clamp(0.045 * Math.exp(0.5 * n(40, 53)) * (1 - 0.8 * dust) * (1 - 0.9 * sand) + 0.37 * fresh + 0.12 * rubble + 0.2 * wall * (1 - wall) * 4, 0.002, 0.4), over = (D: number) => k * Math.exp(-(1.79 + 0.152 / k) * D);
  out.cover = [over(2), over(0.5) - over(2), over(0.125) - over(0.5), k - over(0.125)];
}
