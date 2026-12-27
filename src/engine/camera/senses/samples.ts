import type { BodyFrame } from '../../worlds/frame';
import { SECOND, window as cut, type Moment } from '../../../universe/time/clock';
import packedWgsl from '../../volume/light/packed.wgsl?raw';
import heatWgsl from './heat.wgsl?raw';
import { EVERY, FRONT, KNOCKS, MEMORY, PITCH, SKINS, blurOf, reach, type Medium } from './sense';

/** An answer is this many pixels wide: about 1600 of them across a large picture, as the first sound pictures had. */
export const eachPx = (width: number) => Math.max(1, Math.round(width / 1600));
/** Seconds since the last knock, by the universe's clock; `at` counts on. Away from the clock's zero the knocks return. */
export const momentOf = (clock: Moment, at = 0.12) => cut(clock, BigInt(EVERY) * SECOND).share * EVERY + at;
export const heatCode = `${packedWgsl}\n${heatWgsl}`;
export const SENSE_BYTES = 336, TONE_BYTES = 192;

/** Struct Sense of senses.wgsl. */
export function senseRow(f: Pick<BodyFrame, 'width' | 'height' | 'focal' | 'eyeKm'>, medium: Medium | null, laser: boolean, highM: number, at: number, running: boolean): Float32Array<ArrayBuffer> {
  const each = eachPx(f.width), c = f.eyeKm[0]!, l = Math.hypot(...c), [near, far] = reach(highM), m = medium ?? { sound: 0, loss: [0, 0, 0] };
  const row = new Float32Array(SENSE_BYTES / 4);
  row.set([f.width, f.height, f.focal, each, ...c.map(v => -v / l), laser ? 0 : m.sound, ...m.loss, at, 0, 0, 0, Number(running), ...PITCH.map(p => m.sound / p), EVERY,
    ...(medium ? [0, 1, 2].map(b => blurOf(m, b, f.focal / each)) : [0, 0, 0]), KNOCKS.length, near, 1 / Math.log(far / near), FRONT, MEMORY]);
  KNOCKS.forEach((k, i) => row.set([...k.at, k.t, ...k.e, 0], 28 + 8 * i));
  SKINS.forEach((s, i) => row.set(s, 60 + 4 * i));
  return row;
}
