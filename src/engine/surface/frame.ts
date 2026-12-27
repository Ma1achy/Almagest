/** What the host works out for one picture before anything is drawn: which things, at which level, where on the screen, and their heads. No graphics card in here. */
import type { CameraState, FlightFrames } from '../../core/camera/state';
import type { BodyFrame } from '../worlds/frame';
import type { BodyScene } from '../worlds/scene';
import type { Fields } from '../fields/index';
import type { Seen } from '../things/items';
import type { V3 } from '../../core/matter/types';

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Id of the frame that turns with a sphere's ground (engine/worlds/scene.ts). */
export const groundOf = (scene: BodyScene, sphere: string): string => `${scene.frame.id}/${sphere}/ground`;

/** The world a thing belongs to: the one whose ground it stands on, else the nearest. */
export function worldOf(s: Seen, scene: BodyScene, f: BodyFrame): number {
  const on = f.order.findIndex(b => groundOf(scene, b.id) === s.entry.item.place.frame);
  if (on >= 0) return on;
  let best = 0, least = Infinity;
  f.eyeKm.forEach((c, i) => { const d = Math.hypot(...c.map((x, k) => s.at[k]! / 1e3 - x)) - f.order[i]!.radiusM / 1e3; if (d < least) { least = d; best = i; } });
  return best;
}
/** Warmth of a grey thing in the mean light of the suns there. It stands in for the air's, while nobody owns the field `medium`. */
export function restKelvin(row: number, f: BodyFrame): number {
  const n = f.order.length, at = f.sourceRow.reduce((a, s) => { const o = (row * n + s) * 4, d2 = f.pairs[o]! ** 2 + f.pairs[o + 1]! ** 2 + f.pairs[o + 2]! ** 2; return a + (d2 > 0 ? f.order[s]!.temperatureK ** 4 * f.pairs[o + 3]! ** 2 / d2 : 0); }, 0);
  return Math.max(2.7, (at / 4) ** 0.25);
}

/** Colour of the ground of a sphere, by its id, at a way from its middle, on the ground's axes (kinds/planet/land/store.ts). */
export type SoilAt = (sphere: string, way: V3) => V3 | null;
/** What the head of a thing says (head.ts), but for its places in the pool. */
export function headOf(s: Seen, row: number, f: BodyFrame, fields: Fields, flight: FlightFrames, soilAt?: SoilAt) {
  const c = f.eyeKm[row]!, from = s.at.map((x, k) => x / 1e3 - c[k]!) as unknown as V3, far = Math.hypot(...from), up = s.axes.map(a => dot(a, from) / Math.max(far, 1e-9)) as unknown as V3;
  const star = f.eyeKm[f.sourceRow[0] ?? row]!, way = s.at.map((x, k) => star[k]! - x / 1e3) as unknown as V3, l = Math.max(Math.hypot(...way), 1e-9), sun = s.axes.map(a => dot(a, way) / l) as unknown as V3;
  let wind: V3 = [0, 0, 0], kelvin = restKelvin(row, f);
  const solid = flight.solid?.find(x => x.ground.id === s.entry.item.place.frame);
  if (solid && fields.who('medium') !== 'stub') {
    const o = s.offset, l = Math.hypot(...o), m = fields.at('medium', { body: f.order[row]!.id, dir: [o[0] / l, o[1] / l, o[2] / l], radiusM: f.order[row]!.radiusM });
    wind = s.own.map(a => dot(a, m.velocity)) as unknown as V3; kelvin = m.kelvin;
  }
  const rise = far - f.order[row]!.radiusM / 1e3, l0 = Math.hypot(...s.offset), stands = solid && l0 > 0 && rise - (solid.height ? solid.height(s.offset.map(x => x / l0) as [number, number, number]) * solid.ground.unitPc * 3.0856775814913673e13 : 0) < 0.1;
  const mine = stands ? soilAt?.(f.order[row]!.id, s.offset) : null, soil = mine ? [...mine.map(x => Math.sqrt(x)), 1] : [0, 0, 0, 0];
  return { soil, at: s.at, x: s.axes[0], y: s.axes[1], z: s.axes[2], up, body: row, sun, wind, kelvin, rise_km: rise, shown: 1 };
}

export interface Box { x0: number; y0: number; x1: number; y1: number }
/** Pixels that a ball may touch: never too few. */
export function boxOf(s: Seen, camera: Pick<CameraState, 'width' | 'height'>, focalPx: number, nearM: number): Box | null {
  const r = s.entry.reachM, [x, y, z] = s.at, near = -z - r, far = -z + r, w = camera.width, h = camera.height;
  if (far <= nearM) return null;
  if (near <= Math.max(nearM, 0.05 * r)) return { x0: 0, y0: 0, x1: w, y1: h };
  const side = (v: number, half: number, most: number): [number, number] => [
    Math.max(0, Math.floor(half + focalPx * Math.min((v - r) / near, (v - r) / far) - 1)), Math.min(most, Math.ceil(half + focalPx * Math.max((v + r) / near, (v + r) / far) + 1))];
  const [x0, x1] = side(x, w / 2, w), [y0, y1] = side(y, h / 2, h);
  return x0 < x1 && y0 < y1 ? { x0, y0, x1, y1 } : null;
}
export const cut = (b: Box, top: number, rows: number): Box | null => { const y0 = Math.max(b.y0, top), y1 = Math.min(b.y1, top + rows); return y0 < y1 ? { ...b, y0, y1 } : null; };
export const around = (a: Box | undefined, b: Box): Box => a ? { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) } : b;
