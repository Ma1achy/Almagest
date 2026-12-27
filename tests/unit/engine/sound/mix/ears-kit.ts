import { at } from '../../../../../src/core/camera/frames';
import { succeeded } from '../../../../../src/core/result';
import type { Emit } from '../../../../../src/engine/sound/emit';
import type { Bands, Ears, Path, SoundScene, Source, UnitVec3 } from '../../../../../src/engine/sound/room/faces';
import { BARE_SPHERE_BODY } from '../../../../../src/engine/sound/mix/head.hot';
import { listen, type Listened, type Listening } from '../../../../../src/engine/sound/listen';
import { standingFrame } from '../../../../../src/engine/sound/room/index';
import { bandsOf } from '../../../../../src/makers/sound/wave/bands';
import { impedance } from '../../../../../src/makers/sound/wave/medium';
import { SECOND, type Moment } from '../../../../../src/universe/time/clock';
import { medium, sure } from '../ask';

const frame = standingFrame('ears');
export const AIR = medium('earth-air')!, RATE = 48000, POWER_W = 1e-3;
export const EARS: Ears = { place: at(frame, [0, 0, 0]), velocity: [0, 0, 0], facing: { forward: [0, 0, -1], up: [0, 1, 0] }, body: BARE_SPHERE_BODY };
export const source = (address: string, law = 'tone', numbers: Source['make']['numbers'] = {}): Source => ({ address, kind: 'voices', place: at(frame, [0, 0, 0]), velocity: [0, 0, 0], reach: 1e4, power: bandsOf(() => POWER_W), make: { law, numbers, seed: 1 } });
/** Degrees to the right of ahead. */
export const towards = (deg: number): UnitVec3 => [Math.sin(deg * Math.PI / 180), 0, -Math.cos(deg * Math.PI / 180)];
export const spread = (farM: number): Bands => bandsOf(() => 1 / (4 * Math.PI * farM ** 2));
export const way = (from: string, direction: UnitVec3, farM: number, more: Partial<Path> = {}): Path => ({ from, delay: farM / AIR.soundMps, gain: spread(farM), direction, shift: 1, order: 0, distanceM: farM, ...more });
export const scene = (paths: readonly Path[], more: Partial<SoundScene> = {}): SoundScene => ({ sources: [...new Set(paths.map(p => p.from))].map(a => source(a)), paths, ears: EARS, medium: AIR, ...more });

/** Whole turns and what is left of them, so that a tone is exact at any moment. */
export const tone = (hz: number, powerW = POWER_W): Emit => (_, start, count, m) => {
  const out = new Float32Array(count), first = start * BigInt(RATE) / SECOND % BigInt(RATE), high = Math.sqrt(2 * impedance(m) * powerW);
  for (let i = 0; i < count; i++) out[i] = high * Math.sin(2 * Math.PI * (Number(first) + i) * hz / RATE);
  return succeeded(out);
};
export const knockAt = (atS: number, high = 1): Emit => (_, start, count) => {
  const out = new Float32Array(count), nth = Math.round((atS - Number(start) / Number(SECOND)) * RATE);
  if (nth >= 0 && nth < count) out[nth] = high;
  return succeeded(out);
};
export const heard = (what: SoundScene | ((t: Moment) => SoundScene), emit: Emit, more: Partial<Listening> = {}): Listened =>
  sure(listen(typeof what === 'function' ? what : () => what, { start: 0n, lengthS: 0.3, fullScaleDb: 110, emit, ...more }));
export const levelDb = (pa: Float32Array, fromS = 0.1): number => {
  const part = pa.subarray(Math.round(fromS * RATE));
  return 10 * Math.log10(part.reduce((sum, x) => sum + x * x, 0) / part.length / 4e-10);
};
/** How far the second is behind the first, in seconds. */
export function behind(a: Float32Array, b: Float32Array, hz: number, fromS = 0.1): number {
  const turn = (x: Float32Array) => { let re = 0, im = 0; for (let i = Math.round(fromS * RATE); i < x.length; i++) { re += x[i]! * Math.cos(2 * Math.PI * hz * i / RATE); im -= x[i]! * Math.sin(2 * Math.PI * hz * i / RATE); } return Math.atan2(im, re); };
  let off = (turn(b) - turn(a)) / (2 * Math.PI);
  off -= Math.round(off);
  return -off / hz;
}
