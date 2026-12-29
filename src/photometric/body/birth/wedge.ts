/** The fine piece of a young disc's grid about an eye that stands close to it: `zoom` of photoreal/tools/objects/planet-discs-3/light.py. There each picture named its own; here it follows from where one stands and looks. */
import type { V3 } from '../light';
import { at, type Birth } from './record';

/** From r1 to r2, half its opening in latitude, its middle azimuth and half width; cells and octaves of the billows. */
export interface Wedge { r1: number; r2: number; lat: number; mid: number; half: number; shape: [number, number, number]; octaves: number }
export type WedgePlace = Omit<Wedge, 'shape' | 'octaves'>;
/** Cells of the kept pictures (views.py, WEDGE): a gigabyte. */
export const WHOLE = [560, 280, 800] as const;
export const wedgeBytes = (shape: readonly number[]) => 8 * shape[0]! * shape[1]! * shape[2]!;
/** What is made one after the other: a quick one with an eighth of the cells, then the largest that fits. Neither holds more than a quarter of the `free` bytes; none where that is too little to see. */
export function wedgesIn(free: number): Pick<Wedge, 'shape' | 'octaves'>[] {
  const most = free / 4, cut = (k: number): [number, number, number] => WHOLE.map(n => Math.floor(n * k / 4) * 4) as [number, number, number], k = Math.min(1, Math.cbrt(most / wedgeBytes(WHOLE)));
  if (k < .3) return []; if (k <= .55) return [{ shape: cut(Math.min(k, .5)), octaves: 5 }];
  return [{ shape: cut(.5), octaves: 5 }, { shape: cut(k), octaves: k > .7 ? 6 : 5 }];
}
const step = (x: number, by: number) => Math.round(x / by) * by, turn = (x: number) => x - 2 * Math.PI * Math.round(x / (2 * Math.PI));
/** About the way from the eye to where it looks at the disc, in steps, so that a small move asks for no other. Null: too far off, or too high, to need one. Lengths au, on the disc's axes. */
export function wedgeFor(b: Birth, eye: V3, way: V3): WedgePlace | null {
  const R = Math.hypot(eye[0], eye[1]), rd = at(b, 'rd'); if (R < 3 || R > 2.2 * rd || Math.abs(eye[2]) > .7 * R) return null;
  const l = Math.hypot(...way), d = way.map(x => x / l), down = eye[2] * d[2]! < 0 ? -eye[2] / d[2]! : Infinity, far = Math.min(down, 1.5 * R), to = [eye[0] + far * d[0]!, eye[1] + far * d[1]!], S = Math.max(Math.hypot(to[0]!, to[1]!), .1 * R), a = Math.atan2(eye[1], eye[0]), off = S > .11 * R ? turn(Math.atan2(to[1]!, to[0]!) - a) : 0;
  const lo = Math.min(R, S), hi = Math.max(R, S), r2 = Math.exp(step(Math.log(1.9 * hi), .15)), r1 = Math.max(Math.exp(step(Math.log(.6 * lo), .15)), .12 * r2, b.r0 * 1.5), thick = Math.atan(6.6 * at(b, 'h100') / 100 * (r2 / 100) ** at(b, 'flare')) + .03;
  return { r1, r2, lat: Math.min(.5, step(thick, .02)), mid: step(a + .5 * off, .1), half: Math.min(1.4, step(.5 * Math.abs(off) + .5, .1)) };
}
