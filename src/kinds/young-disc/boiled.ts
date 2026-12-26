/**
 * Discs boiled away by a hot star near by: photoreal/tools/objects/planet-discs-3/proplyd.py. The march is kinds/young-disc/shaders/boiled.wgsl; here are the ten of the kept picture, as `make` drew them from its
 * seed (4), for every eye the same. Lengths in au from the first one, right-handed axes.
 *
 * Light. The old picture's 1 is the hydrogen light of a front square to the hot star, whatever the density: each photon that arrives there gives .46 / 4 pi of an H-alpha photon a steradian.
 * With 1e49 photons a second, 9,656 au off, that is 4.2 erg / s cm2 sr; over a channel .1 um wide, 1.66e15 nMgy a steradian (APPROXIMATE: the old code had no unit).
 * The lines are those an eye sees: a channel outside .38 to .75 um gets none of this light, only the shade of its dust (not done: infrared, millimetres).
 */
import { Table } from '../../engine/table';
import noiseWgsl from './shaders/noise.wgsl?raw';
import layerWgsl from './shaders/layer.wgsl?raw';
import boiledWgsl from './shaders/boiled.wgsl?raw';
import { resolveWgslModule } from '../../engine/gpu/wgsl-modules';
import type { V3 } from '../../core/sunlight';

/** Place; radius of the front, length of the tail, radius of the disc; the disc's pole; way to the hot star; light of the rim, of its own star, depth of dust, key of its noise. */
export const BOILED: readonly (readonly number[])[] = [
  [0, 0, 0, 210, 1500, 88, 0.352208224, 0.754731908, 0.553470066, 0.932054649, 0.18641093, 0.310684883, 1, 1600, 0.7, 5],
  [-1645.78285, 1444.32457, 2387.18326, 66.4726934, 391.02116, 25.021536, 0.0910153521, -0.984782866, 0.148050373, 0.997792396, 0.0333362276, 0.0574371931, 0.819082106, 1207.20134, 0.5, 20],
  [4354.46988, 14703.3196, -2451.40284, 390.937241, 3457.70868, 158.089471, -0.287680726, -0.767935438, -0.57228923, 0.314783475, -0.874335476, 0.369389819, 0.428110181, 584.141667, 0.5, 21],
  [1132.85678, 6588.72106, 805.492179, 118.304793, 1040.24357, 32.7687984, -0.982387738, -0.159410549, 0.0974813284, 0.830934833, -0.50578908, 0.231785915, 1.04016463, 305.008734, 0.5, 22],
  [2705.48738, 8218.58392, -54.561757, 80.1922046, 511.641867, 19.8664644, 0.775444181, -0.165638721, 0.609302992, 0.662949662, -0.676017079, 0.32171207, 1.03428245, 1975.40577, 0.5, 23],
  [-1592.34582, 9168.57404, -4766.98337, 146.303809, 864.868985, 53.0620671, -0.682772513, -0.389280484, 0.6182899, 0.703318047, -0.489263775, 0.515717639, 0.411075397, 466.51773, 0.5, 24],
  [-703.298079, 12832.8072, -1936.12505, 283.84117, 1844.53154, 116.464393, -0.377768305, 0.181582683, 0.907920061, 0.626029448, -0.711805627, 0.318464878, 0.388108402, 1696.61372, 0.5, 25],
  [2996.45894, 13113.4932, -3214.5643, 104.104948, 457.395577, 38.8623821, -0.521687005, 0.851265183, -0.0564823626, 0.42172091, -0.794720414, 0.436544313, 0.460084459, 389.340928, 0.5, 26],
  [4866.47188, 642.573969, 1269.94113, 66.8586085, 391.235143, 20.7159984, -0.772834447, -0.0617668018, 0.631594633, 0.893147929, 0.250089665, 0.373820729, 4.35318638, 6965.54882, 0.5, 27],
  [-2563.99989, 11713.9053, -2658.07606, 93.5505324, 426.750372, 32.4498356, -0.861715187, -0.00256713197, -0.507385796, 0.711680711, -0.610129299, 0.348213735, 0.353147793, 2719.79813, 0.5, 28],
];
export const BOILED_REACH = 2.5e4, HOT: V3 = [9000, 1800, 3000];
export const RIM_NMGY = 1.66e15;
/** The picture the wall was painted on: its axes, width in tangents, and where the hot star stands on it, in cells. */
const WALL = { right: [0.99980006, -0.019996, 0], up: [0.00507097, 0.25354859, 0.96730936], fwd: [0.01934232, 0.96711596, -0.2535993], wide: 1600 * 1.7011753385265442e-4, cells: 5, seed: 4, hot: [16.48771067445008, -6.087689053454687], light: 1 / 12 } as const;
/** Struct Boil of kinds/young-disc/shaders/boiled.wgsl. */
export const BoilRows = new Table('BOIL', { near: ['x', 'y', 'z', 'away'], right: ['x', 'y', 'z', 'pixel'], up: ['x', 'y', 'z', 'width'], fwd: ['x', 'y', 'z', 'height'],
  wallRight: ['x', 'y', 'z', 'cells'], wallUp: ['x', 'y', 'z', 'seed'], wallFwd: ['x', 'y', 'z', 'light'], hot: ['x', 'y'], unit: ['r', 'g', 'b'], turn: ['done:u32', 'first:u32', 'count:u32'], all: 48 } as const);
export const boiledCode = () => resolveWgslModule('kinds/young-disc/shaders/boiled.wgsl', { 'kinds/young-disc/shaders/boiled.wgsl': boiledWgsl, 'kinds/young-disc/shaders/noise.wgsl': noiseWgsl, 'kinds/young-disc/shaders/layer.wgsl': layerWgsl });
const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! });
/** The layer's unit: light up to 2,000 rims. */
export const BOIL_UNIT = 1 / 32;
/** Numbers of its march. From the nearest to the eye on. */
export function boiledNumbers(e: { eye: V3; near: V3; away: number; right: V3; up: V3; fwd: V3; pixel: number; width: number; height: number }): Float32Array<ArrayBuffer> {
  const far = (o: readonly number[]) => (o[0]! - e.eye[0]) ** 2 + (o[1]! - e.eye[1]) ** 2 + (o[2]! - e.eye[2]) ** 2, all = [...BOILED].sort((a, b) => far(a) - far(b));
  return BoilRows.patch({ near: { ...xyz(e.near), away: e.away }, right: { ...xyz(e.right), pixel: e.pixel }, up: { ...xyz(e.up), width: e.width }, fwd: { ...xyz(e.fwd), height: e.height },
    wallRight: { ...xyz(WALL.right), cells: WALL.cells / WALL.wide }, wallUp: { ...xyz(WALL.up), seed: WALL.seed }, wallFwd: { ...xyz(WALL.fwd), light: WALL.light }, hot: { x: WALL.hot[0], y: WALL.hot[1] }, unit: { r: BOIL_UNIT, g: BOIL_UNIT, b: BOIL_UNIT }, turn: { done: 0, first: 0, count: all.length },
    all: [...all.flatMap(o => [o[0]!, o[1]!, o[2]!, o[3]!, o[9]!, o[10]!, o[11]!, o[4]!, o[6]!, o[7]!, o[8]!, o[5]!, ...o.slice(12, 16)]), ...Array<number>(192).fill(0)].slice(0, 192) }).data as Float32Array<ArrayBuffer>;
}
/** Their stars and the hot one. The old picture put so much light into one of its pixels: flux times au^2 for the eye it had. */
export function boiledPoints(): { at: V3; flux: number[] }[] {
  const eye = [-600, -9000, 2300], of = (at: V3, light: number[]) => ({ at, flux: light.map(x => x * 1.7011753385265442e-4 ** 2 * ((at[0] - eye[0]!) * WALL.fwd[0] + (at[1] - eye[1]!) * WALL.fwd[1] + (at[2] - eye[2]!) * WALL.fwd[2]) ** 2) });
  return [...BOILED.map(o => of([o[0]!, o[1]!, o[2]!], [1.2, 1, .7].map(x => x * o[13]! * 5e-2))), of(HOT, [.8, 1, 1.35].map(x => x * 9e4))];
}
