/** A map laid flat: the whole world, as wide as twice its height, north up and east to the right. Plain numbers in, plain pixels out; no page and no graphics card. */
import { shown } from '../../observe/dark-matter-look';
import { NUMBER_RAMPS } from '../../observe/numbers';
import type { V3 } from '../light';
import type { Scale, WorldMap } from './record';

const DEG = Math.PI / 180;
export type Colour = readonly [number, number, number];
/** Ten even steps: one reads a step off the scale, not a shade. */
export const STEPS = 10;
/** Told apart by everybody, also in grey as far as eight can be (Okabe and Ito 2008). */
const KINDS: readonly Colour[] = [[.34, .71, .91], [.9, .62, 0], [0, .62, .45], [.94, .89, .26], [0, .45, .7], [.84, .37, 0], [.8, .47, .65], [.75, .75, .75]];
/** Where there is no number: land, and sea. */
export const NONE: readonly [Colour, Colour] = [[.17, .19, .2], [.07, .09, .11]];
const pack = (c: Colour) => (255 << 24 | Math.round(255 * c[2]) << 16 | Math.round(255 * c[1]) << 8 | Math.round(255 * c[0])) >>> 0;

export const stepsOf = (s: Scale) => s.of === 'kinds' ? s.names.length : s.of === 'regions' ? s.count : s.of === 'shore' ? 2 * STEPS : s.steps ?? STEPS;
/** Every colour of a scale in its order, the least first. */
export function coloursOf(s: Scale): Colour[] {
  if (s.of === 'kinds') return s.names.map((_, i) => s.colours?.[i] ?? KINDS[i % KINDS.length]!);
  // Hues a golden angle apart, in three lightnesses: two that stand side by side are seldom alike.
  if (s.of === 'regions') return Array.from({ length: s.count }, (_, i) => shown(.5 + .13 * (i % 3), .09, i * 137.508 % 360));
  // Deep water is dark and shallow water light; low land is dark again, so that the coast is the sharpest edge there is, and summits are nearly white.
  if (s.of === 'shore') return Array.from({ length: 2 * STEPS }, (_, i) => { const t = i % STEPS / (STEPS - 1); return i < STEPS ? shown(.2 + .6 * t, .055 + .05 * Math.sin(Math.PI * t), 250 - 25 * t) : shown(.36 + .6 * t, .1 * (1 - .85 * t * t), 120 - 60 * t); });
  const n = stepsOf(s), ramp = NUMBER_RAMPS[s.of === 'signed' ? 'two-sided' : s.ramp ?? 'embers'];
  return Array.from({ length: n }, (_, i) => ramp(s.of === 'signed' ? (i + .5) / n : .1 + .88 * i / (n - 1)));
}
/** Which of them a number has. What lies past an end of the scale has the end's colour. -1: none. */
export function stepOf(s: Scale, v: number): number {
  if (!Number.isFinite(v)) return -1;
  if (s.of === 'kinds' || s.of === 'regions') return v >= 0 && v < stepsOf(s) ? Math.floor(v) : -1;
  const t = s.of === 'shore' ? v < 0 ? Math.min(.5 - 1e-6, .5 - .5 * v / s.low) : .5 + .5 * v / s.high : s.of === 'signed' ? (v / s.most + 1) / 2 : s.log ? Math.log(Math.max(v, s.low) / s.low) / Math.log(s.high / s.low) : (v - s.low) / (s.high - s.low);
  const n = stepsOf(s); return Math.min(n - 1, Math.max(0, Math.floor(t * n + 1e-9)));
}
/** The number at a share of the scale's length, 0 to 1. */
export const valueAt = (s: Exclude<Scale, { of: 'kinds' | 'regions' }>, t: number) => s.of === 'shore' ? t < .5 ? s.low * (1 - 2 * t) : s.high * (2 * t - 1) : s.of === 'signed' ? s.most * (2 * t - 1) : s.log ? s.low * (s.high / s.low) ** t : s.low + t * (s.high - s.low);

export const toward = (lat: number, lon: number): V3 => { const c = Math.cos(lat * DEG); return [c * Math.cos(lon * DEG), c * Math.sin(lon * DEG), Math.sin(lat * DEG)]; };
export const placeOf = (d: V3) => ({ lat: Math.asin(Math.max(-1, Math.min(1, d[2]))) / DEG, lon: Math.atan2(d[1], d[0]) / DEG });
/** The place under a point of the map, shares of its width and height; and the point of a place. */
export const underPoint = (x: number, y: number) => ({ lat: 90 - 180 * Math.min(1, Math.max(0, y)), lon: 360 * Math.min(1, Math.max(0, x)) - 180 });
export const pointOf = (lat: number, lon: number): [number, number] => [(((lon + 180) % 360 + 360) % 360) / 360, (90 - lat) / 180];

/** `sea`: whether a place is under the sea; its edge is drawn as a line. */
export function flat(map: WorldMap, w: number, h: number, sea?: (d: V3) => boolean, at = map.along?.first): Uint32Array<ArrayBuffer> {
  const out = new Uint32Array(w * h), colours = coloursOf(map.scale).map(pack), none = NONE.map(pack), under = new Uint8Array(w * h), lines = !!map.courses;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const { lat, lon } = underPoint((x + .5) / w, (y + .5) / h), d = toward(lat, lon), o = y * w + x, wet = !!sea?.(d); under[o] = Number(wet);
    const k = lines ? -1 : stepOf(map.scale, map.read(d, at)); out[o] = k < 0 ? none[Number(wet)]! : colours[k]!;
  }
  if (sea) {
    // White on dark and black on light, so that it shows on any colour; grey under arrows, which are white.
    const light = (c: number) => .3 * (c & 255) + .59 * (c >> 8 & 255) + .11 * (c >> 16 & 255) > 120, was = out.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * w + x; if (under[o]) continue; const beside = under[y * w + (x + 1) % w]! || under[y * w + (x + w - 1) % w]! || y + 1 < h && under[o + w]! || y && under[o - w]!; if (beside) out[o] = light(was[o]!) ? 0xff13100b : map.way ? 0xffa89f9a : 0xffffffff; }
  }
  lay(map, w, h, out, colours); return out;
}
/** The courses of a map into a picture of this size: in the colours of their numbers, or all in one, over the map of something else. */
export function lay(map: WorldMap, w: number, h: number, out: Uint32Array, colours: readonly number[] | number): void {
  // Over another map only the greater half of the scale: all of them would hide it.
  const least = typeof colours === 'number' ? stepsOf(map.scale) / 2 : 0;
  if (map.courses) for (const c of map.courses()) {
    const a = placeOf(c.from), b = placeOf(c.to), [x0, y0] = pointOf(a.lat, a.lon), [x1, y1] = pointOf(b.lat, b.lon); let dx = x1 - x0; if (dx > .5) dx -= 1; if (dx < -.5) dx += 1;
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx) * w, Math.abs(y1 - y0) * h))), k = stepOf(map.scale, c.value); if (k < least) continue;
    // The greater river stays on top where two share a dot.
    for (let i = 0; i <= n; i++) { const x = (x0 + dx * i / n) * w, y = (y0 + (y1 - y0) * i / n) * h, o = Math.min(h - 1, Math.floor(y)) * w + ((Math.floor(x) % w) + w) % w, there = typeof colours === 'number' ? -1 : colours.indexOf(out[o]!); if (there < k) out[o] = typeof colours === 'number' ? colours : colours[k]!; }
  }
}
/** Arrows of a map that has a way: each a foot and a head, in shares of the map, `long` its greatest length in shares of the width. Even over the map, none at the very poles. */
export function arrows(map: WorldMap, across: number, long: number, at = map.along?.first): { from: [number, number]; to: [number, number] }[] {
  const most = map.fastest ?? (map.scale.of === 'amount' ? map.scale.high : 0); if (!map.way || !(most > 0)) return [];
  const out: { from: [number, number]; to: [number, number] }[] = [], down = Math.round(across / 2);
  for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) {
    const x = (i + .5) / across, y = (j + .5) / down, { lat, lon } = underPoint(x, y), [e, n] = map.way(toward(lat, lon), at), l = Math.hypot(e, n); if (!(l > 0) || Math.abs(lat) > 82) continue;
    const k = long * Math.min(1, .35 + .65 * l / most) / l; out.push({ from: [x - k * e / 2, y + k * n], to: [x + k * e / 2, y - k * n] });
  }
  return out;
}
