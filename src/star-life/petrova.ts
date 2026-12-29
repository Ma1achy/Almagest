/**
 * The Petrova view in plain numbers: what petrova-points.wgsl and petrova-look.wgsl are given. The filter is a record: another life with another drive line is another record of the same kind.
 * Looks: glow2.py over the study's own picture (star-life/clips.py `fly`, stars-look/develop.py).
 */
import { Table } from '../engine/table';
import { phase, rate, type Moment } from '../universe/clock';
import { CELL, DAY, planck } from './old/cell';
import { LUMP_MEAN, LUMPS, POINTS, SHADOW, type V3 } from './arc';
import { SPARK } from './spark';
import { CLOTH, NET, VEIL } from './veil';

export interface PetrovaObs { /** The filter on the drive line, over the picture, where the scene has star life. */ petrova?: boolean }
export const PETROVA_KEYS = ['petrova'] as const satisfies readonly (keyof PetrovaObs)[];
/** A filter on a drive line: middle and width, m; how it is shown. `key`: what the brightest `share` of the picture reaches; `heat`: exposure of all that is not the line. */
export interface LineFilter { at: number; wide: number; /** strength of the threads */ core: number; /** green and blue over red: where the line is thin, where it is thick, and the brightness between */ hue: { thin: readonly [number, number]; thick: readonly [number, number]; from: number }; rest: V3; /** strength of the halo, exposure, grain */ glow: number; exposure: number; grain: number; key: number; share: number; heat: number; /** blurs of the halo: pixels at 1280 across, and share */ blurs: readonly (readonly [number, number])[]; /** strength of the eye's glare */ glare: number }
export const PETROVA: LineFilter = { at: 26e-6, wide: .5e-6, core: .40, hue: { thin: [.010, .085], thick: [.018, .138], from: .22 }, rest: [.030, .040, .062], glow: .62, exposure: 1.5, grain: .004, key: .55, share: .015, heat: .35, blurs: [[4, .30], [14, .26], [42, .22], [120, .16]], glare: .8 };
/** How the veils are developed; their colour is the line's own (LineFilter.hue). Ours, after the owner's references. */
export const CLOTH_LOOK = { /** among the cells: the glow of all the rest lies over everything, broad and deep red */ within: { key: 1.05, behind: .85, ground: .028, floor: .03, cloud: [[60, .132], [170, .108]] as const }, key: 1.6, share: .03, most: 14, floor: .10, toe: .35, glow: .5, exposure: 1.25, blurs: [[4, .34], [13, .28], [38, .22], [110, .16]] as const } as const;
/** Radii from the stream within which it is seen as veils, and past which it is the line alone. */
export const CLOTHS_FROM = [30, 90] as const;
/** The veils' view: ArcRows' numbers with the net's, and the cells a second over the shadow of one, for a width of a radius at mean speed. */
export const VeilRows = new Table('VEIL', { right: ['x', 'y', 'z', 'focal'], up: ['x', 'y', 'z', 'wide'], ahead: ['x', 'y', 'z', 'high'], eye: ['x', 'y', 'z', 'near'], shine: ['out', 'back', 'days', 'points'], hour: ['a', 'b', 'c', 'pad'], share: ['a', 'b', 'c', 'mean'], net: ['rows', 'cols', 'cloths', 'numbers'], flow: ['way', 'blaze', 'out', 'back'] } as const);
export function veilRows(e: PetrovaEye, arc: Float32Array, near: number, way: number, a: { out: number; back: number; days: number; radiusM: number }, cloths: number): Float32Array<ArrayBuffer> {
  // A cloth is two radii long across for a width of one, less its thin borders.
  const [r, u, f] = e.rows, flow = (n: number) => n * SHADOW / (2 * way * a.radiusM / (a.days * DAY) * a.radiusM * 1.65), out = new Float32Array(4 * VeilRows.rows);
  VeilRows.writeSome({ right: { x: r[0], y: r[1], z: r[2], focal: e.focal }, up: { x: u[0], y: u[1], z: u[2], wide: e.width / 2 }, ahead: { x: f[0], y: f[1], z: f[2], high: e.height / 2 }, eye: { x: e.eye[0], y: e.eye[1], z: e.eye[2], near }, net: { rows: NET.rows, cols: NET.cols, cloths, numbers: CLOTH.rows }, flow: { way, blaze: VEIL.blaze, out: flow(a.out), back: flow(a.back) } }, out);
  out.set(arc.subarray(ArcRows.float('shine'), 4 * ArcRows.rows), VeilRows.float('shine')); return out;
}
/** The light the study counts in: a surface of 5000 K in the filter. */
export const UNIT_K = 5000;
/** 26 um light leaves a star from higher up, where it is cooler than it looks; clean cloud of the carbon world. */
export const HIGH = .87, CLOUD_K = 235;
export const inFilter = (kelvin: number, f: LineFilter = PETROVA) => planck(f.at, kelvin) / planck(f.at, UNIT_K);

export const ArcRows = new Table('ARC', { eye: ['x', 'y', 'z', 'focal'], shine: ['out', 'back', 'days', 'points'], hour: ['a', 'b', 'c', 'cloth'], share: ['a', 'b', 'c', 'mean'] } as const);
export const PetrovaRows = new Table('PETROVA', {
  right: ['x', 'y', 'z', 'focal'], up: ['x', 'y', 'z', 'levels'], ahead: ['x', 'y', 'z', 'core'], world: ['x', 'y', 'z', 'radius'], sunward: ['x', 'y', 'z', 'hides'], star: ['x', 'y', 'z', 'radius'],
  heat: ['star', 'cloud', 'crowd', 'exposure'], size: ['width', 'height', 'share', 'key'], glare: 3, glow: 3, colour: ['green', 'blue', 'core', 'exposure'], halo: ['green', 'blue', 'from', 'strength'], cold: ['r', 'g', 'b', 'grain'],
  cloth: ['near', 'key', 'share', 'most'], layer: ['floor', 'toe', 'glow', 'exposure'], over: ['pad0', 'pad1', 'pad2', 'behind'], many: ['pad3', 'pad4', 'pad5', 'sparks'], clothGlow: 3, cloud: 3, sparkGlow: ['a', 'b', 'c', 'ground'],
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
export interface PetrovaScene { /** share of the star's light held back */ cover: number; kelvin: number; /** radii */ world: V3; worldRadius: number; /** days a cell flies one way */ days: number; /** cells that fly now over those the strands were made for */ flying?: { out: number; back: number } }
const RATES = LUMPS.map(([every]) => rate(every * DAY));
/** `from`: the moment that the study shows. */
export function arcRows(e: PetrovaEye, s: PetrovaScene, made: { shine: ArrayLike<number> }, now: Moment, from: Moment, cloth = 0, f: LineFilter = PETROVA): Float32Array<ArrayBuffer> {
  const unit = planck(f.at, UNIT_K) * f.wide, [a, b, c] = RATES.map(r => phase(now - from, r)) as V3;
  return ArcRows.write({ eye: { x: e.eye[0], y: e.eye[1], z: e.eye[2], focal: e.focal }, shine: { out: made.shine[0]! / unit * (s.flying?.out ?? 1), back: made.shine[1]! / unit * (s.flying?.back ?? 1), days: s.days, points: POINTS }, hour: { a, b, c, cloth }, share: { a: LUMPS[0][1], b: LUMPS[1][1], c: LUMPS[2][1], mean: LUMP_MEAN } });
}
export function petrovaRows(e: PetrovaEye, s: PetrovaScene, near = 0, inside = 0, f: LineFilter = PETROVA): Float32Array<ArrayBuffer> {
  const [r, u, a] = e.rows, off = (p: V3): V3 => [p[0] - e.eye[0], p[1] - e.eye[1], p[2] - e.eye[2]], w = off(s.world), o = off([0, 0, 0]), d = Math.hypot(...s.world), k = spreads(e.width, e.height, e.focal, f), xyz = (v: V3) => ({ x: v[0], y: v[1], z: v[2] }), rgb = (v: V3) => ({ r: v[0], g: v[1], b: v[2] });
  const crowd = inFilter(CELL.T, f);
  return PetrovaRows.write({ right: { ...xyz(r), focal: e.focal }, up: { ...xyz(u), levels: k.levels }, ahead: { ...xyz(a), core: k.core }, world: { ...xyz(w), radius: s.worldRadius }, sunward: { ...xyz(s.world.map(x => -x / d) as V3), hides: Number(Math.hypot(...w) < d) }, star: { ...xyz(o), radius: 1 },
    heat: { star: inFilter(s.kelvin * HIGH, f) * (1 - s.cover) + s.cover * crowd, cloud: inFilter(CLOUD_K, f), crowd, exposure: f.heat }, size: { width: e.width, height: e.height, share: f.share, key: f.key }, glare: k.glare, glow: k.glow,
    colour: { green: f.hue.thin[0], blue: f.hue.thin[1], core: f.core, exposure: f.exposure }, halo: { green: f.hue.thick[0], blue: f.hue.thick[1], from: f.hue.from, strength: f.glow }, cold: { ...rgb(f.rest), grain: f.grain },
    cloth: { near, key: CLOTH_LOOK.key + (CLOTH_LOOK.within.key - CLOTH_LOOK.key) * inside, share: CLOTH_LOOK.share, most: CLOTH_LOOK.most }, layer: { floor: CLOTH_LOOK.floor + (CLOTH_LOOK.within.floor - CLOTH_LOOK.floor) * inside, toe: CLOTH_LOOK.toe, glow: CLOTH_LOOK.glow, exposure: CLOTH_LOOK.exposure }, over: { pad0: 0, pad1: 0, pad2: 0, behind: 1 + (CLOTH_LOOK.within.behind - 1) * inside }, many: { pad3: 0, pad4: 0, pad5: 0, sparks: SPARK.most }, clothGlow: spreads(e.width, e.height, e.focal, { ...f, blurs: CLOTH_LOOK.blurs }).glow, cloud: spreads(e.width, e.height, e.focal, { ...f, blurs: CLOTH_LOOK.within.cloud }).glow.map(x => x * inside), sparkGlow: { a: .10, b: .08, c: .06, ground: CLOTH_LOOK.within.ground * inside } });
}
