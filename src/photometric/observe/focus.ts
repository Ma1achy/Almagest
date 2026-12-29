/**
 * What of a picture is sharp: a real thin lens before the film or the sensor. The old programs of the plants and the imagined places drew it with rays (living-ground, rock-world/core/src/trace.rs `ray`:
 * each from another place of a round lens, all through one place of a plane at the sharp distance). A point at the depth z along the view then spreads over a disc
 *   focal length in pixels x width of the lens x |1/z - 1/sharp distance|
 * wide, in pixels. That is the law of a lens whose picture is framed as it stands, so it is the one here too; gpu/focus.ts draws it from the finished light and its distances.
 *
 * A pixel has one distance, that of the first surface along its ray; the open sky, stars and galaxies are without end. Cloud, mist and gas write no distance of their own: what of them stands before a surface is spread as
 * that surface is, and before the sky as the sky. From a hundred metres on that is right within a pixel or so for the lenses of these cameras; mist close about the eye comes out sharper than it should.
 */
import type { CameraState } from '../../core/camera';
import { onFilm } from '../../graph/looks';
import { evaluatePupilSample, type PhysicalCameraConfig } from '../camera-optics';
import { filmDevice } from '../film/device';
import type { BodyScene } from '../body/scene';
import type { ObsState } from '../types';
import { PINHOLE, shutAt, type Opening } from './opening';

export interface FocusObs {
  /** `auto`: on what stands in the middle or at `focusAt`; `hand`: at `focusM`; `far`: without end; `off`: all is sharp, as through a pinhole. Absent: `auto` for a camera with a lens of its own, `off` for telescopes and the ideal camera. */
  focusMode?: 'auto' | 'hand' | 'far' | 'off';
  /** Sharp distance for `hand`, m along the view. */
  focusM?: number;
  /** Where `auto` looks: shares of the picture from its left and its top. Absent: the middle. */
  focusAt?: readonly [number, number];
  /** The opening, where it is not to be the lens's own: how many blades (0: round), how round they are (0 to 1), turned by, degrees; the share of its width that a mirror in the middle covers; and how the glass is corrected,
   * -1 to 1: above 0 blurred lights behind the sharp place have soft edges, under 0 bright ones. */
  irisBlades?: number; irisCurve?: number; irisTurnDeg?: number; irisRing?: number; lensRim?: number;
}
/** A lens as the shader takes it. Its width is `widthM`, or `focalM` over the f-number that the meter has set. */
export interface Lens {
  widthM: number; focalM: number;
  /** f-number, 0: the meter's, from `reads` (which word of its state); its smallest, at which the blades are out of the way. */
  ratio: number; reads: number; widest: number;
  blades: number; curve: number; /** rad */ turn: number; /** Share of the width that a mirror in the middle covers. */ ring: number;
  /** Stops lost in the corner wide open, where the barrel cuts the pupil to a cat's eye. */ corner: number;
  /** How far the outermost rays miss the sharp place wide open, mm on the film, above 0 where they fall short; and pixels a mm there. */ rimMm: number; /** -1 to 1 in place of that, where it is asked for. */ rimAsked?: number;
  /** A pupil with a form of its own, a telescope's (camera-optics.ts evaluatePupilSample), in place of blades. */ pupil?: Parameters<typeof evaluatePupilSample>[0];
  mode: 'auto' | 'hand' | 'far'; focusM: number; at: readonly [number, number];
}
/** The lens of an old picture (body/scene.ts `lens`). */
export interface OldLens { /** Half its width, m. */ radiusM: number; focusM: number; /** Its blades; absent: round. */ blades?: number; /** The eye of that picture, in the frame whose id ends with `frame` (absent: the ground it stood on), m. Absent: the lens stays wherever the eye goes. */ eye?: readonly [number, number, number]; frame?: string }

/** Under this width of the largest disc, pixels, nothing is drawn. */
export const LEAST_PX = 0.5;
const MIDDLE = [0.5, 0.5] as const;
/** How much of an old picture's lens is left where the eye has gone from its place: all of it close by, none half the sharp distance away. */
export function oldShare(l: OldLens, camera: CameraState): number {
  if (!l.eye) return 1;
  const at = camera.place?.at; if (camera.mode !== 'fly' || !at?.frame.id.endsWith(l.frame ?? '/world/ground')) return 0;
  const gone = Math.hypot(...l.eye.map((x, i) => x - at.offset[i]!)) / l.focusM, t = Math.min(1, Math.max(0, (gone - 0.05) / 0.45)); return 1 - t * t * (3 - 2 * t);
}
type Instrument = Pick<PhysicalCameraConfig, 'lens' | 'focalLengthM' | 'virtualCamera'> & NonNullable<Lens['pupil']>;
const RAD = Math.PI / 180, within = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** What the visitor has set of the opening goes before the lens's own. */
function opened(l: Lens, o: FocusObs): Lens {
  const { irisBlades: n, irisCurve: c, irisTurnDeg: t, irisRing: r, lensRim } = o; if (n === undefined && c === undefined && t === undefined && r === undefined && lensRim === undefined) return l;
  // A rim that is asked for is as strong as that of a disc of 6 pixels at the least, on whatever lens.
  return { ...l, ...n !== undefined && { blades: Math.round(within(n, 0, 24)), pupil: undefined }, ...c !== undefined && { curve: within(c, 0, 1) }, ...t !== undefined && { turn: t * RAD }, ...r !== undefined && { ring: within(r, 0, .8), pupil: undefined }, ...lensRim !== undefined && { rimAsked: within(lensRim, -1, 1) } };
}
/** The lens this picture is taken with, or null: all of it is sharp. `camera`: as it is framed; `instrument`: the camera in use where there is no film in it. */
export function lensOf(obs: ObsState, camera: CameraState, instrument: Instrument, scene: BodyScene | null): Lens | null {
  const { focusMode: asked, focusM } = obs, at = obs.focusAt ?? MIDDLE, mode = asked === 'hand' && !(focusM! > 0) ? 'auto' : asked; if (mode === 'off') return null;
  const how = { mode: mode ?? 'auto' as const, focusM: focusM ?? 0, at }, round = { focalM: 0, ratio: 0, reads: 0, widest: 0, blades: 0, curve: 0, turn: 0, ring: 0, corner: 0, rimMm: 0 };
  if (onFilm(obs)) {
    const { lens } = filmDevice(obs.filmDevice!) as { lens: ReturnType<typeof filmDevice>['lens'] & { bladeCurve?: number; ring?: number } }, focalM = (camera.filmFocalMm ?? lens.focalMm!) / 1e3, wide = lens.fRange![0]!, fixed = obs.filmAutomatic === false;
    // The records give the spread of the round form's error where it is least; the outermost rays miss by some twice that (mean square of rho^3 over the opening, 1/4).
    return opened({ ...round, widthM: 0, focalM, ratio: fixed ? obs.filmAperture ?? wide : 0, widest: wide, blades: lens.blades ?? 0, curve: lens.bladeCurve ?? 0, ring: lens.ring ?? 0, corner: lens.mechanicalEv ?? 0, rimMm: 2e-3 * (lens.aberrationUm ?? 0), ...how }, obs);
  }
  if (instrument.lens) return opened({ ...round, widthM: 0, focalM: instrument.focalLengthM, ratio: obs.exposureProgram && obs.exposureProgram !== 'M' ? 0 : instrument.focalLengthM / instrument.apertureDiameterM, reads: 1, widest: instrument.lens.fNumberRange[0], ...how }, obs);
  // The ideal camera has the lens of an old picture where it stands in its place, and one of its own only by its focus and a width that are both asked for.
  if (!mode) { const old = scene?.lens, share = old && !obs.lookChosen ? oldShare(old, camera) : 0; return share > 0 ? opened({ ...round, widthM: 2 * old!.radiusM * share, blades: old!.blades ?? 0, mode: 'hand', focusM: old!.focusM, at }, obs) : null; }
  if (!instrument.virtualCamera) return opened({ ...round, widthM: instrument.apertureDiameterM, pupil: instrument, ring: instrument.centralObstructionRatio, ...how }, obs);
  const width = obs.apertureDiameterM ?? 2 * (scene?.lens?.radiusM ?? 0); return width ? opened({ ...round, widthM: width, ...how }, obs) : null;
}
/** Width of the widest lens it can be, m. */
export const widthOf = (l: Lens): number => l.widthM || l.focalM / (l.ratio || l.widest);
/** Whether anything can be out of focus by LEAST_PX when nothing is nearer than `nearM`: two depths differ by no more than 1 / nearM, and none from a sharp place set by hand by more than from that itself. */
export const mayBlur = (l: Lens | null, focalPx: number, nearM: number): l is Lens => !!l && focalPx * widthOf(l) * Math.max(1 / nearM, l.mode === 'hand' ? 1 / l.focusM : 0) >= LEAST_PX;
/** Its opening as far as it is known before the picture has been looked at: `auto` without end, the meter's f-number wide open. */
export function openingOf(l: Lens | null, v: { width: number; height: number; focalPx: number }): Opening {
  if (!l) return PINHOLE; const ratio = l.widthM ? l.ratio : l.ratio || l.widest, stop = ratio ? l.widest / ratio : 1, half = Math.hypot(v.width, v.height), lost = l.widthM ? 0 : Math.min(Math.PI / 2 * (1 - 2 ** (-l.corner * stop ** 4)), 1.4);
  return { widthM: widthOf(l), sharp: l.mode === 'hand' ? 1 / l.focusM : 0, focalPx: v.focalPx, shut: l.widest ? shutAt(l.blades, ratio, l.widest) : 1, blades: l.blades, curve: l.curve, turn: l.turn, ring: l.ring, cut: [lost * v.width / half, lost * v.height / half], rimPx: rimOf(l, v.focalPx) * stop ** 3, ratio };
}
/** Wide open, pixels. */
const rimOf = (l: Lens, focalPx: number) => l.rimAsked !== undefined ? 2.4 * l.rimAsked : l.focalM ? l.rimMm * focalPx / (1e3 * l.focalM) : 0;

/** Width of the blur disc, pixels, of something at a depth, m along the view. */
export const blurPx = (focalPx: number, widthM: number, depthM: number, focusM: number): number => focalPx * widthM * Math.abs(1 / depthM - 1 / focusM);
/** The blur that still counts as sharp: a 1500th of the picture's diagonal, the usual circle of confusion. */
export const sharpPx = (width: number, height: number): number => Math.hypot(width, height) / 1500;
/**
 * From where to where a picture is sharp, m along the view; `to` may be Infinity. For the marks on the focus strip.
 * `width`, `height`: of the picture, pixels; `focalPx`: core/camera.ts cameraFocalPx of the framed camera; `widthM`: focal length over f-number.
 */
export function sharpRange(v: { width: number; height: number; focalPx: number; widthM: number }, focusM: number): { from: number; to: number } {
  const slack = sharpPx(v.width, v.height) / (v.focalPx * v.widthM), at = 1 / focusM, far = at - slack; return { from: 1 / (at + slack), to: far > 0 ? 1 / far : Infinity };
}
/** The nearest focus at which all beyond is sharp, m. */
export const hyperfocal = (v: { width: number; height: number; focalPx: number; widthM: number }): number => v.focalPx * v.widthM / sharpPx(v.width, v.height);

/** Levels of the light's pyramid: one takes discs of up to BASE x 2^level pixels radius. */
export const LEVELS = 6, BASE = 3, REACH = 2 * BASE, SIDE = 2 * REACH + 1;
export const ROWS = 4 * (REACH + 1);
/** The stamps of a telescope's own pupil, a row for every quarter of a texel of radius, each summing to 1: which share of a point's light every texel round it gets. focus.wgsl `focus_stamp` makes the same of a lens with blades. */
export function pupilStamps(pupil: NonNullable<Lens['pupil']>): Float32Array<ArrayBuffer> {
  const out = new Float32Array(ROWS * SIDE * SIDE), N = 3, half = pupil.apertureDiameterM / 2;
  for (let i = 0; i < ROWS; i++) {
    const r = Math.max(i / 4, .5), at = i * SIDE * SIDE; let sum = 0;
    for (let k = 0; k < SIDE * SIDE; k++) { let t = 0; for (let j = 0; j < N * N; j++) { const x = k % SIDE - REACH + (j % N + .5) / N - .5, y = Math.floor(k / SIDE) - REACH + (Math.floor(j / N) + .5) / N - .5; t += evaluatePupilSample(pupil, x / r * half, y / r * half, half / (N * r)).amp ** 2; } out[at + k] = t; sum += t; }
    if (sum > 0) for (let k = 0; k < SIDE * SIDE; k++) out[at + k]! /= sum; else out[at + (SIDE * SIDE >> 1)] = 1;
  }
  return out;
}
export const FOCUS_FLOATS = 24;
/** Struct Lens of focus.wgsl. `packed`: a word a pixel, else four; `share`: how far the focus goes on to what it now finds. */
export function focusRow(l: Lens, v: { width: number; height: number; stride: number; focalPx: number; packed: boolean; share: number }): Float32Array<ArrayBuffer> {
  return new Float32Array([v.width, v.height, v.stride, Number(v.packed), v.focalPx, l.widthM, l.focalM, l.ratio, { auto: 0, hand: 1, far: 2 }[l.mode], l.focusM, l.at[0] * v.width, l.at[1] * v.height, l.blades, l.corner, l.widest, v.share, l.reads, LEAST_PX, l.curve, l.turn, l.ring, rimOf(l, v.focalPx), Number(!!l.pupil), 0]);
}
