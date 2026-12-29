/**
 * The Petrova view in plain numbers: what petrova-points.wgsl and petrova-look.wgsl are given. The filter is a record: another life with another drive line is another record of the same kind.
 * Looks: glow2.py over the study's own picture (star-life/clips.py `fly`, stars-look/develop.py).
 */
import { Table } from '../engine/table';
import { phase, rate, type Moment } from '../universe/clock';
import { CELL, DAY, planck } from './old/cell';
import { LUMP_MEAN, LUMPS, POINTS, type V3 } from './arc';

export interface PetrovaObs { /** The filter on the drive line, over the picture, where the scene has star life. */ petrova?: boolean }
export const PETROVA_KEYS = ['petrova'] as const satisfies readonly (keyof PetrovaObs)[];
/** A filter on a drive line: middle and width, m; how it is shown. `key`: what the brightest `share` of the picture reaches; `heat`: exposure of all that is not the line. */
export interface LineFilter { at: number; wide: number; line: V3; halo: V3; rest: V3; /** strength of the halo, exposure, grain */ glow: number; exposure: number; grain: number; key: number; share: number; heat: number; /** blurs of the halo: pixels at 1280 across, and share */ blurs: readonly (readonly [number, number])[]; /** strength of the eye's glare */ glare: number }
export const PETROVA: LineFilter = { at: 26e-6, wide: .5e-6, line: [.40, .40 * .030, .40 * .17], halo: [1, .010, .115], rest: [.030, .040, .062], glow: .62, exposure: 1.5, grain: .004, key: .55, share: .015, heat: .35, blurs: [[4, .30], [14, .26], [42, .22], [120, .16]], glare: .8 };
/** The light the study counts in: a surface of 5000 K in the filter. */
export const UNIT_K = 5000;
/** 26 um light leaves a star from higher up, where it is cooler than it looks; clean cloud of the carbon world. */
export const HIGH = .87, CLOUD_K = 235;
export const inFilter = (kelvin: number, f: LineFilter = PETROVA) => planck(f.at, kelvin) / planck(f.at, UNIT_K);

export const ArcRows = new Table('ARC', { eye: ['x', 'y', 'z', 'unused'], shine: ['out', 'back', 'days', 'points'], hour: ['a', 'b', 'c', 'unused'], share: ['a', 'b', 'c', 'mean'] } as const);
export const PetrovaRows = new Table('PETROVA', {
  right: ['x', 'y', 'z', 'focal'], up: ['x', 'y', 'z', 'levels'], ahead: ['x', 'y', 'z', 'core'], world: ['x', 'y', 'z', 'radius'], sunward: ['x', 'y', 'z', 'hides'], star: ['x', 'y', 'z', 'radius'],
  heat: ['star', 'cloud', 'crowd', 'exposure'], size: ['width', 'height', 'share', 'key'], glare: 3, glow: 3, colour: ['r', 'g', 'b', 'exposure'], halo: ['r', 'g', 'b', 'strength'], cold: ['r', 'g', 'b', 'grain'],
} as const);

/** Coarser images: the first at half the picture's size, down to one a few points across. */
export const levelsOf = (width: number, height: number): number => Math.max(1, Math.min(12, Math.floor(Math.log2(Math.max(2, Math.min(width, height) / 2)))));
/** Spread of level l read through the smooth kernel, pixels of the picture. */
export const spreadOf = (l: number): number => Math.sqrt(4 ** (l + 1) * 7 / 12 - .75);
/** A bell of this spread as a mix of two levels of the same mean square. */
function between(out: Float32Array, spread: number, share: number, levels: number): void {
  let l = 0; while (l < levels - 1 && spreadOf(l + 1) < spread) l++;
  const a = spreadOf(l) ** 2, b = spreadOf(l + 1) ** 2, t = l + 1 < levels ? Math.min(1, Math.max(0, (spread ** 2 - a) / (b - a))) : 0;
  out[l]! += share * (1 - t); if (t > 0) out[l + 1]! += share * t;
}
/** The halo's four blurs, and the eye's glare (develop.py `eye_kernel`: 10 / th^3 + 5 / th^2, th in degrees, a core of its own; the even veil of the lens) as shares of the levels: 1 / (r^2 + c^2)^a is a sum of bells of every width. */
export function spreads(width: number, height: number, focal: number, f: LineFilter = PETROVA): { levels: number; core: number; glare: Float32Array; glow: Float32Array } {
  const levels = levelsOf(width, height), glow = new Float32Array(12), glare = new Float32Array(12), most = Math.max(width, height), deg = 2 * Math.atan(width / 2 / focal) * 180 / Math.PI / width, c = .55 * deg + .035, sr = (deg * Math.PI / 180) ** 2;
  for (const [s, share] of f.blurs) between(glow, s * width / 1280, share, levels);
  for (let l = 0; l < levels; l++) {
    const s2 = spreadOf(l) ** 2; if (Math.sqrt(s2) > .4 * most) break;
    const s = 1 / (2 * s2 * deg * deg), cut = Math.exp(-s * c * c) * Math.log(4) * 2 * Math.PI * s2 * sr * f.glare;
    // What falls back on the very pixel it came from is not spread.
    glare[l] = cut * (10 * s ** 1.5 / .8862269 + 5 * s) * (1 - Math.min(1, 1 / (2 * Math.PI * s2)));
  }
  between(glare, .277 * most, .012 * f.glare, levels);
  const all = glare.reduce((a, b) => a + b, 0), k = Math.min(1, .6 / all); for (let l = 0; l < 12; l++) glare[l]! *= k;
  return { levels, core: 1 - all * k, glare, glow };
}

/** Where the eye is, on the study's axes and in radii of the star: rows right, up, ahead. */
export interface PetrovaEye { eye: V3; rows: readonly [V3, V3, V3]; focal: number; width: number; height: number }
export interface PetrovaScene { /** share of the star's light held back */ cover: number; kelvin: number; /** radii */ world: V3; worldRadius: number; /** days a cell flies one way */ days: number }
const RATES = LUMPS.map(([every]) => rate(every * DAY));
/** `from`: the moment that the study shows. */
export function arcRows(e: PetrovaEye, s: PetrovaScene, made: { shine: ArrayLike<number> }, now: Moment, from: Moment, f: LineFilter = PETROVA): Float32Array<ArrayBuffer> {
  const unit = planck(f.at, UNIT_K) * f.wide, [a, b, c] = RATES.map(r => phase(now - from, r)) as V3;
  return ArcRows.write({ eye: { x: e.eye[0], y: e.eye[1], z: e.eye[2], unused: 0 }, shine: { out: made.shine[0]! / unit, back: made.shine[1]! / unit, days: s.days, points: POINTS }, hour: { a, b, c, unused: 0 }, share: { a: LUMPS[0][1], b: LUMPS[1][1], c: LUMPS[2][1], mean: LUMP_MEAN } });
}
export function petrovaRows(e: PetrovaEye, s: PetrovaScene, f: LineFilter = PETROVA): Float32Array<ArrayBuffer> {
  const [r, u, a] = e.rows, off = (p: V3): V3 => [p[0] - e.eye[0], p[1] - e.eye[1], p[2] - e.eye[2]], w = off(s.world), o = off([0, 0, 0]), d = Math.hypot(...s.world), k = spreads(e.width, e.height, e.focal, f), xyz = (v: V3) => ({ x: v[0], y: v[1], z: v[2] }), rgb = (v: V3) => ({ r: v[0], g: v[1], b: v[2] });
  const crowd = inFilter(CELL.T, f);
  return PetrovaRows.write({ right: { ...xyz(r), focal: e.focal }, up: { ...xyz(u), levels: k.levels }, ahead: { ...xyz(a), core: k.core }, world: { ...xyz(w), radius: s.worldRadius }, sunward: { ...xyz(s.world.map(x => -x / d) as V3), hides: Number(Math.hypot(...w) < d) }, star: { ...xyz(o), radius: 1 },
    heat: { star: inFilter(s.kelvin * HIGH, f) * (1 - s.cover) + s.cover * crowd, cloud: inFilter(CLOUD_K, f), crowd, exposure: f.heat }, size: { width: e.width, height: e.height, share: f.share, key: f.key }, glare: k.glare, glow: k.glow,
    colour: { ...rgb(f.line), exposure: f.exposure }, halo: { ...rgb(f.halo), strength: f.glow }, cold: { ...rgb(f.rest), grain: f.grain } });
}
