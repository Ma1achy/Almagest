// source: cloud/planet-land-2 planet-surfaces/worlds.ts, height.ts
import { acos, asin, atan2, exp, hypot, log2, positivePower, pow, pow2, tanh, two } from '../../../../../core/math/det';
import { CELLS, direction, faceOf, nodeAt, texelM } from '../../../../../core/math/geometry/cube';
import { tape } from '../../../../../core/tape/record';
import { REACH, basins, exposure, gather, lostCraterSlope, secondaries, stamp, type Crater, type CraterLaw, type Ground } from '../craters';
import { add, clamp, cross, dot, fbm, hash4, len, lost, mix, noise, ridges, sat, scale, shown, smooth, unit } from '../../../terrain/noise';
import type { Substance } from '../spectra';
import { climateOf, lies, weathered, type Weathered } from '../weathered';
import { globeLevel } from '../../../../life/alien/sites/globe';
import { broaden, lieOf, type PlacedLand } from '../../made/placed';
import { grows, type Lie } from '../../site-place';
import { FIRST, insideOf, type Inside } from '../inside';
import { showsStrewn, strew, type Strewn } from '../../made/strewn';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { madeList, madeWorld, painted, type MadeKind, type MadeWorld } from '../../made/index';
import { madeHeights } from '../../made/page';
import type { Planet } from '../../living/record';
import { LIVE, globeOf, livingMatter, livingPlaces, livingSheet, type Living, type LivingSheet } from '../../living/ground/relief';
import { boundsOf, formOf, reach as formReach, type Form, type SmallBody } from '../../../../cosmos/small-bodies/form';
import { STUFF, type Stuff } from '../../../../cosmos/small-bodies/stuff';

export interface SmallLand { body: SmallBody; stuff: Stuff }

export interface Land { crust?: import('../../../../../universe/elements').Inventory; seed: number; gravity: number; oldestGyr: number;   inside?: number;   close?: boolean;   planet?: Planet;   place?: PlacedLand;   made?: MadeKind;   strewn?: Strewn;   grown?: boolean;   floats?: number; small?: SmallLand }
export interface SmallWorldState { body: SmallBody; stuff: Stuff; form: Form; far: (d: Vector3) => number; fastFar: (d: Vector3) => number; topM: number; bottomM: number }
export interface World extends Omit<Land, 'made' | 'inside' | 'small'> {
  inside: Inside;
  made?: MadeWorld;
  placed?: { lie: Lie; level: number };
  radiusM: number;
  law: CraterLaw;
  low: Vector3;
  basins: Crater[];
  weathered: Weathered;
  living?: Living;
  small?: SmallWorldState;
}
const EMPTY_INSIDE: Inside = { swells: [], shields: [], rift: null, low: FIRST.low };
const EMPTY_WEATHERED: Weathered = new Float64Array(0);
export const TOP_M = 23000, BOTTOM_M = -12000;
export function endsOf(land: Pick<Land, 'small'> | undefined, radiusM: number): { top: number; bottom: number } {
  if (!land?.small) return { top: TOP_M, bottom: BOTTOM_M };
  const f = formOf(land.small.body);
  const { lowM, highM } = boundsOf(f, radiusM);
  return { top: highM, bottom: lowM };
}
export function unevenOf(land: Pick<Land, 'small'> | undefined, radiusM: number): boolean {
  if (!land?.small) return false;
  const { top, bottom } = endsOf(land, radiusM);
  return Math.max(Math.abs(top), Math.abs(bottom)) > 0.05 * radiusM;
}
export function world(land: Land, radiusM: number): World {
  if (land.small) {
    const { body, stuff } = land.small;
    const form = formOf(body);
    const far = (d: Vector3) => radiusM * formReach(form, d);
    const N = 32, W = N + 1, table = new Float64Array(6 * W * W);
    for (let f = 0, k = 0; f < 6; f++) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++, k++) {
      table[k] = far(direction(f, 2 * i / N - 1, 2 * j / N - 1));
    }
    const fastFar = (d: Vector3) => {
      const { face, u, v } = faceOf(d), x = (u + 1) / 2 * N, y = (v + 1) / 2 * N;
      const i = Math.min(Math.floor(x), N - 1), j = Math.min(Math.floor(y), N - 1), s = x - i, q = y - j, k = (face * W + j) * W + i;
      return (table[k]! * (1 - s) + table[k + 1]! * s) * (1 - q) + (table[k + W]! * (1 - s) + table[k + W + 1]! * s) * q;
    };
    const { lowM, highM } = boundsOf(form, radiusM);
    const law: CraterLaw = { g: Math.max(land.gravity, 1e-5), mars: false, wear: 0.6, dmin: 0 };
    return settled({ ...land, made: undefined, radiusM, law, inside: FIRST, low: FIRST.low, basins: [], weathered: weathered(climateOf(land)), small: { body, stuff, form, far, fastFar, topM: highM, bottomM: lowM } });
  }
  if (land.made) {
    const emptyLaw: CraterLaw = { g: Math.max(land.gravity, 1e-5), mars: false, wear: 0, dmin: 0 };
    return {
      ...land,
      radiusM,
      made: madeWorld(land.made, radiusM, land.seed),
      small: undefined,
      inside: EMPTY_INSIDE,
      low: FIRST.low,
      law: emptyLaw,
      basins: [],
      weathered: EMPTY_WEATHERED,
    };
  }
  if (land.planet) {
    const emptyLaw: CraterLaw = { g: Math.max(land.gravity, 1e-5), mars: false, wear: 0, dmin: 0 };
    return settled({
      ...land,
      radiusM,
      made: undefined,
      small: undefined,
      inside: EMPTY_INSIDE,
      low: FIRST.low,
      law: emptyLaw,
      basins: [],
      weathered: EMPTY_WEATHERED,
      living: { planet: land.planet, radiusM, globe: globeOf(land.planet, radiusM), ...grows(land) && { grown: true } },
    });
  }
  const law: CraterLaw = { g: land.gravity, mars: true, wear: 2, dmin: 6, wet: [exposure(3.55), exposure(3.75)] };
  const inside = land.inside === undefined ? FIRST : insideOf(land.inside, land.gravity);
  const wide = basins(radiusM, exposure(land.oldestGyr), law, land.seed + 900).filter(k => k.R < 2e5 || k.n1 > exposure(3.7));
  return settled({ ...land, made: undefined, small: undefined, radiusM, law, inside, low: inside.low, basins: wide, weathered: weathered(climateOf(land)) });
}
function settled(w: World): World {
  if (w.place) { const lie = lieOf(w.place, direction), { radiusM } = w; w.placed = { lie, level: w.place.level ?? (w.place.alien && globeLevel(w.place.alien.id)) ?? groundHeight(w, Math.max(0, Math.round(log2(texelM(radiusM, 0) / 100))))(lie.mid) }; }
  return w;
}

const RELIEF_FIELDS = { h: 0, relief: 1, age: 2, sand: 3, rift: 4, low: 5 }, FIELDS = 6;
const SHIELD_CAP = pow(0.86, 0.85), TWO32 = two(32);

const warp = (d: Vector3, f: number, a: number, s: number): Vector3 => {
  const q = scale(d, f), o: Vector3 = [0, 0, 0];
  for (let i = 0, k = 1; i < 3; i++, k *= 2) {
    o[0] += noise(q[0] * k, q[1] * k, q[2] * k, s + i) / k;
    o[1] += noise(q[0] * k + 31, q[1] * k, q[2] * k, s + 7 + i) / k;
    o[2] += noise(q[0] * k, q[1] * k + 17, q[2] * k, s + 13 + i) / k;
  }
  return unit(add(d, scale(o, a)));
};

function macro(w: World, d: Vector3, o: Float64Array, i: number): void {
  const s = w.seed, n = (f: number, seed: number) => noise(d[0] * f, d[1] * f, d[2] * f, s + seed);
  const small = Math.min(1, w.radiusM / 2.5e5);
  const low = smooth(0.03, 0.17, dot(warp(d, 2.2, 0.16, s), w.low) - 0.12);
  let h = (mix(1800, -3900, low) + mix(500, 180, low) * fbm(d, 0.7, 1, 0.8, 0.02, s + 5, 0.01)) * small;
  let age = exposure(mix(w.oldestGyr, w.oldestGyr - 0.6, low)), relief = mix(0.35, 0.05, low);
  let bulge = 0;
  for (const v of w.inside.swells) { const sw = acos(clamp(dot(d, v.at), -1, 1)) / v.wide, b = exp(-(sw * sw)); h += v.high * b * small; bulge = Math.max(bulge, b); }
  age = mix(age, exposure(2.6), smooth(0.25, 0.7, bulge)); relief *= 1 - 0.8 * smooth(0.2, 0.7, bulge);
  for (const v of w.inside.shields) {
    const t = acos(clamp(dot(d, v.at), -1, 1)) / v.radius * (1 + 0.05 * n(20, 33));
    if (t > 1.25) continue;
    const oneMinusT = 1 - t, up = 0.5 * (oneMinusT + Math.sqrt(oneMinusT * oneMinusT + 0.006)) * smooth(1.25, 1.05, t), cone = v.height * positivePower(up, 0.85), pit = v.height * (0.13 * smooth(0.17, 0.13, t) + 0.04 * smooth(0.09, 0.07, t));
    h += (Math.min(cone, v.height * SHIELD_CAP) - pit) * small; age = mix(age, exposure(0.6), smooth(1.2 + 0.15 * n(14, 34), 0.8, t)); relief *= smooth(0.9, 1.2, t);
  }
  let cut = 0; const r = w.inside.rift;
  if (r) {
    const along = atan2(dot(d, r.ahead), dot(d, r.from)), off = asin(clamp(dot(d, r.pole), -1, 1)) + 0.016 * n(9, 55) + 0.008 * n(23, 56);
    const half = r.wide * smooth(r.begins, r.begins + 0.25, along) * smooth(r.ends, r.closes, along) * (1 + 0.45 * noise(along * 9, 0.5, 0.5, s + 57));
    cut = half > 0.001 ? smooth(half + 0.0035, half - 0.0055, Math.abs(off) + 0.0032 * n(90, 65) + 0.0016 * Math.abs(n(260, 66))) : 0;
    h -= r.deep * cut * smooth(r.begins, r.begins + 0.3, along) * small; age = mix(age, exposure(0.7), cut);
    relief = Math.max(relief, 0.55 * smooth(0, 0.2, cut) * smooth(1, 0.7, cut));
  }
  o[i] = h; o[i + RELIEF_FIELDS.relief] = relief; o[i + RELIEF_FIELDS.age] = age; o[i + RELIEF_FIELDS.rift] = cut; o[i + RELIEF_FIELDS.low] = low;
  o[i + RELIEF_FIELDS.sand] = 0.9 * smooth(0.75, 1.9, 0.6 * n(9, 59) + 0.6 * n(34, 60) + 0.4 * n(110, 61) + 0.28 * n(330, 62) + 1.2 * cut);
}

const cubic = (t: number) => [((-0.5 * t + 1) * t - 0.5) * t, (1.5 * t - 2.5) * t * t + 1, ((-1.5 * t + 2) * t + 0.5) * t, (0.5 * t - 0.5) * t * t];

export interface Sheet {
  x0: number; y0: number; nx: number; ny: number;
  h: Float64Array;
  lost: Float32Array; age: Float32Array; fresh: Float32Array; m: Float64Array;
  held: Float32Array; wake: Float32Array;
  rubble: Float32Array;
}
export { FIELDS, RELIEF_FIELDS };

function wind(d: Vector3, seed: number): Vector3 {
  const e = cross([0, 0, 1], d), n = cross(d, e), a = 0.7 * noise(d[0] * 1.9, d[1] * 1.9, d[2] * 1.9, seed + 70), b = 0.7 * noise(d[0] * 1.9, d[1] * 1.9, d[2] * 1.9, seed + 74);
  const v = add(scale(e, 1.5 * smooth(0.25, 0.6, Math.abs(d[2])) - 0.75 + 0.5 * a), scale(n, 0.35 * smooth(-0.2, 0.2, -d[2]) - 0.17 + 0.7 * b));
  return scale(v, 1 / Math.sqrt(dot(v, v) + 0.06));
}
function drawn(p: Vector3, to: Vector3, l0: number, H: number, texel: number, seed: number, lmin: number): number {
  let s = 0;
  const decay = pow2(-H);
  for (let o = 0, l = l0, a = 1; l >= lmin; o++, l /= 2, a *= decay) {
    const w = shown(l, texel);
    if (w <= 0) break;
    let v = 0;
    for (let k = -2; k <= 2; k++) v += noise((p[0] + 0.7 * k * l * to[0]) / l + 0.37 * o, (p[1] + 0.7 * k * l * to[1]) / l + 0.71 * o, (p[2] + 0.7 * k * l * to[2]) / l, seed + o * 131);
    s += w * a * v / 2.8;
  }
  return s;
}
const WAKE = 9, WAKES = 8000;

const BLOCK = 9, COARSE = 8;
interface Round { texel: number; c: Vector3; r: number; craters: Crater[]; behind: Crater[] }
const near = (k: Crater, c: Vector3, r: number) => len(add(k.c, scale(c, -1))) < r + REACH * k.R;
function cratersRound(w: World, texel: number, c: Vector3, r: number): Round {
  const craters = w.basins.filter(k => near(k, c, r)), behind = w.basins.filter(k => k.R < 1.5e5), oldest = exposure(w.oldestGyr), R = w.radiusM;
  gather(c, r, R, oldest, w.law, w.seed + 901, 2 * texel, craters);
  for (const k of [...craters]) secondaries(k, w.law, R, c, r, 2 * texel, craters);
  craters.sort((a, b) => b.R - a.R || a.id - b.id);
  gather(c, r, R, oldest, w.law, w.seed + 901, Math.max(WAKES, 4 * texel), behind, WAKE);
  return { texel, c, r, craters, behind };
}
const rounds = new WeakMap<World, Round>();
export function gatherFor(w: World, face: number, level: number, x0: number, y0: number, wide: number): void {
  if (w.made || w.living || w.small) return;
  const R = w.radiusM, at = (x: number, y: number) => scale(direction(face, nodeAt(level, x), nodeAt(level, y)), R), c = at(x0 + wide / 2, y0 + wide / 2);
  const r = 1.02 * Math.max(...[[0, 0], [wide, 0], [0, wide], [wide, wide]].map(([a, b]) => len(add(at(x0 + a!, y0 + b!), scale(c, -1)))));
  rounds.set(w, cratersRound(w, texelM(R, level), c, r));
}
function cratersOf(w: World, texel: number, c: Vector3, r: number): Pick<Round, 'craters' | 'behind'> {
  const round = rounds.get(w);
  if (round?.texel !== texel || len(add(c, scale(round.c, -1))) + r > round.r) return cratersRound(w, texel, c, r);
  const touches = (k: Crater): boolean => (!k.of || touches(k.of)) &&
    (k.within === undefined ? near(k, c, r) : hypot(k.c[0] - c[0], k.c[1] - c[1], k.c[2] - c[2]) <= r + k.within);
  return { craters: round.craters.filter(touches), behind: round.behind.filter(k => k.within === undefined || touches(k)) };
}
export function sheet(w: World, face: number, level: number, x0: number, y0: number, nx: number, ny: number): Sheet {
  const s = wild(w, face, level, x0, y0, nx, ny);
  if (w.strewn && showsStrewn(w.radiusM, level)) strew(w.strewn, w.seed, w.radiusM, nx * ny, i => direction(face, nodeAt(level, x0 + i % nx), nodeAt(level, y0 + Math.floor(i / nx))), s.h);
  if (w.placed) broaden(w.place!, w.placed.lie, w.placed.level, w.radiusM, nx * ny, i => direction(face, nodeAt(level, x0 + i % nx), nodeAt(level, y0 + Math.floor(i / nx))), s.h, (s as Partial<LivingSheet>).water);
  return s;
}
export function sheetPlaces(w: World, face: number, level: number, x0: number, y0: number, nx: number, ny: number): { sheet: Sheet; fill(i: number): void } {
  if (!w.living || w.made || w.strewn || w.placed || tape) return { sheet: sheet(w, face, level, x0, y0, nx, ny), fill() {} };
  const lazy = livingPlaces(w.living, face, level, x0, y0, nx, ny), done = new Uint8Array(nx * ny);
  return { sheet: lazy.sheet, fill: i => { if (!done[i]) { done[i] = 1; lazy.fill(i); } } };
}
function wild(w: World, face: number, level: number, x0: number, y0: number, nx: number, ny: number): Sheet {
  if (w.small) return smallSheet(w, w.small, face, level, x0, y0, nx, ny);
  if (w.made) return madeHeights(w.made, face, level, x0, y0, nx, ny);
  if (w.living) return livingSheet(w.living, face, level, x0, y0, nx, ny);
  const n = nx * ny, out: Sheet = { x0, y0, nx, ny, h: new Float64Array(n), lost: new Float32Array(n), age: new Float32Array(n), fresh: new Float32Array(n), held: new Float32Array(n), wake: new Float32Array(n), rubble: new Float32Array(n), m: new Float64Array(n * FIELDS) };
  const R = w.radiusM, texel = texelM(R, level), at = (x: number, y: number) => direction(face, nodeAt(level, x), nodeAt(level, y));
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
      for (const k of [RELIEF_FIELDS.relief, RELIEF_FIELDS.age, RELIEF_FIELDS.sand, RELIEF_FIELDS.rift]) out.m[o + k] = Math.max(out.m[o + k]!, 0);
    }
  }
  const reach = (x: number, y: number, wx: number, wy: number) => {
    const c = scale(at(x + wx / 2, y + wy / 2), R);
    let r = 0;
    for (const [a, b] of [[0, 0], [wx, 0], [0, wy], [wx, wy]]) r = Math.max(r, len(add(scale(at(x + a!, y + b!), R), scale(c, -1))));
    return { c, r: 1.02 * r };
  };
  const all = reach(x0, y0, nx - 1, ny - 1), { craters, behind } = cratersOf(w, texel, all.c, all.r);
  const tails: { k: Crater; to: Vector3; side: Vector3; long: number }[] = [];
  for (const k of behind) if (k.left > 0.2 && len(add(k.c, scale(all.c, -1))) < all.r + WAKE * k.R) {
    const c = unit(k.c), blows = wind(c, w.seed), to = unit(blows), u = hash4(k.id | 0, 1, 1, w.seed) / TWO32;
    if (u < 0.55 * len(blows)) tails.push({ k, to, side: cross(c, to), long: 3 + (WAKE - 3) * u / 0.55 });
  }
  tails.sort((a, b) => b.k.R - a.k.R || a.k.id - b.k.id);
  const broadly = tape && new Float64Array(n), cratered = tape && new Float64Array(n);
  for (let by = 0; by < ny; by += BLOCK) for (let bx = 0; bx < nx; bx += BLOCK) {
    const wx = Math.min(BLOCK, nx - bx), wy = Math.min(BLOCK, ny - by), c = reach(x0 + bx, y0 + by, wx - 1, wy - 1), some = craters.filter(k => near(k, c.c, c.r)), blown = tails.filter(t => len(add(t.k.c, scale(c.c, -1))) < c.r + WAKE * t.k.R);
    for (let y = by; y < by + wy; y++) for (let x = bx; x < bx + wx; x++) {
      const i = y * nx + x, o = i * FIELDS, d = at(x0 + x, y0 + y), p = scale(d, R), age = out.m[o + RELIEF_FIELDS.age]!, rough = out.m[o + RELIEF_FIELDS.relief]!;
      lost.v = 0;
      const g: Ground = { h: 0, n1: age, fresh: 0, rubble: 0, cover: [] };
      for (const k of some) {
        const a = p[0] - k.c[0], b = p[1] - k.c[1], e = p[2] - k.c[2], q = a * a + b * b + e * e;
        if (q < REACH * REACH * k.R * k.R) stamp(k, Math.sqrt(q), [a, b, e], texel, g, age);
      }
      if (broadly) { broadly[i] = out.m[o]!; cratered![i] = out.m[o]! + g.h; }
      const small = Math.min(1, R / 2.5e5);
      out.h[i] = out.m[o]! + g.h + (ridges(p, 48000, 700 * Math.max(rough, 0.03), 0.8, texel, w.seed + 100, 40) + fbm(p, 40, 0.5 * (0.35 + rough), 0.8, texel, w.seed + 130, 0.01)) * small;
      out.lost[i] = lost.v + lostCraterSlope(texel, g.n1, w.law);
      out.age[i] = g.n1; out.fresh[i] = sat(g.fresh); out.rubble[i] = g.rubble;
      let clear = 1, dry = 1;
      for (const { k, to, side, long } of blown) {
        const q = scale(add(p, scale(k.c, -1)), 1 / k.R), s = dot(q, to), t = dot(q, side), r = hypot(s, t);
        if (Math.abs(t) > 1.5 || s > long || s < -0.8) continue;
        const f = noise(s * 0.9, t * 3.1, k.ph, k.id | 0), edge = 0.85 * Math.sqrt(Math.max(1 - s / long, 0)) + 0.1 * f;
        if (s > 0 && s < long && r > 0.9) clear *= 1 - smooth(edge + 0.3, edge - 0.3, Math.abs(t) + 0.16 * noise(s * 1.3, t * 7, k.ph, (k.id | 0) + 1)) * pow(1 - s / long, 0.8) * smooth(0.9, 1.2, r);
        if (k.R > 7000 && r < 0.75) dry *= 1 - smooth(0.42, 0.34, hypot(s - 0.22, t) + 0.06 * noise(s * 6, t * 6, k.ph, (k.id | 0) + 2) + 0.05 * f);
      }
      out.wake[i] = 1 - clear; out.held[i] = 1 - dry;
    }
  }
  if (tape) {
    const rough = (values: Float64Array) => ({ kind: 'height' as const, width: nx, height: ny, values });
    tape.step('plates: highlands, swells, rift', { inside: w.inside }, { height: broadly }, rough(broadly!));
    tape.step('craters', { gathered: craters.length, oldestGyr: w.oldestGyr, law: w.law }, { height: cratered }, rough(cratered!));
    tape.step('wear: ridges, fine relief and wind', { tails: tails.length }, { height: out.h, sand: out.held, wake: out.wake }, rough(out.h.slice()));
  }
  return out;
}

export function groundHeight(w: World, level: number): (d: Vector3) => number {
  const n = CELLS / 2 * two(level), last = [-1, -1, -1];
  let h: Float64Array;
  return d => {
    const { face, u, v } = faceOf(d), x = (u + 1) * n, y = (v + 1) * n, i = Math.min(Math.floor(x), 2 * n - 1), j = Math.min(Math.floor(y), 2 * n - 1), a = x - i, b = y - j;
    if (face !== last[0] || i !== last[1] || j !== last[2]) { h = sheet(w, face, level, i, j, 2, 2).h; last.splice(0, 3, face, i, j); }
    return (h[0]! * (1 - a) + h[1]! * a) * (1 - b) + (h[2]! * (1 - a) + h[3]! * a) * b;
  };
}

export const DRY = ['basalt', 'sandstone', 'dust', 'stained soil', 'dark sand', 'shale'] as const;
export const listOf = (land: { planet?: Planet; made?: MadeKind | MadeWorld }): readonly Substance[] => land.made && !painted(land.made) ? madeList(land.made) : land.planet || land.made ? LIVE : DRY;
export interface Matter {
  share: Float64Array;
  loose: number;
  cover: [number, number, number, number];
  wet?: number;
  water?: number;
}
const LIES = new Float64Array(4);
const below = (x: number) => 1 / (1 + exp(-1.7 * x));

function smallSheet(w: World, s: SmallWorldState, face: number, level: number, x0: number, y0: number, nx: number, ny: number): Sheet {
  const n = nx * ny, R = w.radiusM, texel = texelM(R, level);
  const out: Sheet = { x0, y0, nx, ny, h: new Float64Array(n), lost: new Float32Array(n), age: new Float32Array(n), fresh: new Float32Array(n), held: new Float32Array(n), wake: new Float32Array(n), rubble: new Float32Array(n), m: new Float64Array(n * FIELDS) };
  const at = (x: number, y: number) => direction(face, nodeAt(level, x), nodeAt(level, y));
  const surfAt = (x: number, y: number) => { const d = at(x, y); return scale(d, s.far(d)); };
  const mid = surfAt(x0 + (nx - 1) / 2, y0 + (ny - 1) / 2);
  let rad = texel;
  for (const [dx, dy] of [[0, 0], [nx - 1, 0], [0, ny - 1], [nx - 1, ny - 1]]) {
    rad = Math.max(rad, len(add(surfAt(x0 + dx!, y0 + dy!), scale(mid, -1))));
  }
  const oldest = exposure(Math.min(4.1, s.body.ageGyr));
  const craters: Crater[] = [];
  const maxD = 0.25 * R;
  if (2 * texel < maxD) {
    gather(mid, rad * 1.15, R, oldest, w.law, w.seed + 901, Math.max(2 * texel, 0.05), craters, REACH, s.fastFar);
    for (let i = craters.length - 1; i >= 0; i--) if (2 * craters[i]!.R > maxD) craters.splice(i, 1);
    craters.sort((a, b) => b.R - a.R || a.id - b.id);
  }
  const roughScale = Math.min(R * 0.015, Math.max(0.25, R * 0.008 * (0.4 + s.form.blocks)));
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const i = y * nx + x, o = i * FIELDS, d = at(x0 + x, y0 + y), r0 = s.far(d), p = scale(d, r0);
    lost.v = 0;
    const g: Ground = { h: 0, n1: oldest, fresh: 0, rubble: 0, cover: [] };
    for (const k of craters) {
      const a = p[0] - k.c[0], b = p[1] - k.c[1], e = p[2] - k.c[2], q = a * a + b * b + e * e;
      if (q < REACH * REACH * k.R * k.R) stamp(k, Math.sqrt(q), [a, b, e], texel, g, oldest);
    }
    const fine = fbm(p, Math.max(R * 0.08, 2), roughScale, 0.78, texel, w.seed + 130, 0.01);
    const baseH = r0 - R;
    out.m[o] = baseH;
    out.m[o + RELIEF_FIELDS.relief] = 0.4 + s.form.blocks;
    out.m[o + RELIEF_FIELDS.age] = oldest;
    out.h[i] = Math.max(baseH + g.h + fine, -0.95 * R);
    out.lost[i] = lost.v + lostCraterSlope(texel, g.n1, w.law);
    out.age[i] = g.n1;
    out.fresh[i] = sat(g.fresh);
    out.rubble[i] = sat(Math.max(g.rubble, s.form.blocks));
  }
  return out;
}

export function matter(w: World, d: Vector3, s: Sheet, i: number, rise: Vector3, texel: number, out: Matter): void {
  if (w.living) return livingMatter(w.living, d, s as LivingSheet, i, rise, texel, out);
  if (w.small) {
    const tan = len(rise), fresh = sat(0.75 * s.fresh[i]!), rubble = s.rubble[i]!;
    const steepRock = smooth(0.45, 0.9, tan);
    const bare = sat(Math.max(steepRock, fresh, 0.25 * rubble));
    const dark = 1 - STUFF[w.small.stuff].albedo;
    const q = out.share;
    q.fill(0);
    q[0] = bare * (0.65 + 0.35 * dark);
    q[1] = bare * (0.35 - 0.35 * dark);
    q[2] = (1 - bare) * (0.35 + 0.35 * (1 - dark));
    q[3] = (1 - bare) * 0.25 * dark;
    q[4] = Math.max(0, 1 - q[0] - q[1] - q[2] - q[3]);
    out.loose = sat(1 - bare);
    const k = clamp(w.small.form.blocks * (1 - 0.4 * steepRock) + 0.2 * fresh, 0.01, 0.55);
    const over = (D: number) => k * exp(-(1.79 + 0.152 / k) * D);
    out.cover = [over(2), over(0.5) - over(2), over(0.125) - over(0.5), k - over(0.125)];
    return;
  }
  const o = i * FIELDS, m = s.m, h = s.h[i]!, seed = w.seed, n = (f: number, k: number) => noise(d[0] * f, d[1] * f, d[2] * f, seed + k), p = scale(d, w.radiusM), tan = len(rise), blows = wind(d, seed), rubble = s.rubble[i]!;
  const spread = Math.sqrt(s.lost[i]! / 2 + 0.0016), wall = below((tan - 0.5) / spread), rift = m[o + RELIEF_FIELDS.rift]!, low = m[o + RELIEF_FIELDS.low]!, fresh = 0.75 * s.fresh[i]!;
  const pile = h + 420 * n(14, 41) + 90 * n(90, 42), bed = (thick: number, k: number) => shown(2 * thick, texel * Math.max(tan, 0.02)) * noise(0.5, 0.5, pile / thick, seed + k);
  const laid = sat(0.25 + 0.5 * smooth(0.02, 0.35, rift) + 0.25 * smooth(0.5, 1.5, n(5, 43)) + 0.3 * low - 0.25), hard = sat(0.5 + 0.35 * bed(900, 44) + 0.3 * bed(210, 45) + 0.25 * bed(38, 46));
  const local = clamp((h - m[o]!) / 1200, -1, 1), still = 0.75 * n(1.7, 47) + 0.45 * n(4.1, 48) + 0.45 + 0.8 * smooth(2500, 6000, h) - 0.3 * low + 0.5 * drawn(p, blows, 700e3, 0.55, texel, seed + 50, 300) + 0.6 * local;
  const calm = still - 1.1 * tanh(still / 0.4) * s.wake[i]!, climbs = smooth(0.55, 0.3, tan), much = 0.1 * exp(-1.9 * calm) + 0.5 * m[o + RELIEF_FIELDS.sand]! * rift + 0.6 * s.held[i]!, supply = climbs * much / (1 + 0.8 * much);
  LIES.fill(0);
  for (const [t, q] of [[tan, 0.5], [Math.abs(tan - 1.2 * spread), 0.25], [tan + 1.2 * spread, 0.25]] as const) { lies(w.weathered, 0, t, supply, h, q * (1 - laid), LIES); lies(w.weathered, 1, t, supply, h, q * laid, LIES); }
  const rock = LIES[0]!, coat = LIES[1]!, moving = LIES[2]!;
  const bare = Math.max(rock, fresh, 0.3 * rubble), rest = (1 - bare) / Math.max(1 - rock, 1e-6);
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
  // source: Golombek & Rapp 1997
  const k = clamp(0.045 * exp(0.5 * n(40, 53)) * (1 - 0.8 * dust) * (1 - 0.9 * sand) + 0.37 * fresh + 0.12 * rubble + 0.2 * wall * (1 - wall) * 4, 0.002, 0.4), over = (D: number) => k * exp(-(1.79 + 0.152 / k) * D);
  out.cover = [over(2), over(0.5) - over(2), over(0.125) - over(0.5), k - over(0.125)];
}

export function heightsOf(w: World, radiusM: number): (d: Vector3, cellM: number) => number {
  const kept = new Map<string, Float64Array>(), side = CELLS + 1;
  return (d, cellM) => {
    const level = Math.max(0, Math.round(log2(texelM(radiusM, 0) / cellM))), n = CELLS / 2 * two(level), { face, u, v } = faceOf(d), x = Math.min((u + 1) * n, 2 * n - 1e-6), y = Math.min((v + 1) * n, 2 * n - 1e-6), i = Math.floor(x / CELLS), j = Math.floor(y / CELLS), key = `${level}/${face}/${i}/${j}`;
    let h = kept.get(key); if (!h) kept.set(key, h = sheet(w, face, level, i * CELLS, j * CELLS, side, side).h as Float64Array);
    const p = Math.floor(x) - i * CELLS, q = Math.floor(y) - j * CELLS, a = x - Math.floor(x), b = y - Math.floor(y), o = q * side + p; return (h[o]! * (1 - a) + h[o + 1]! * a) * (1 - b) + (h[o + side]! * (1 - a) + h[o + side + 1]! * a) * b;
  };
}
