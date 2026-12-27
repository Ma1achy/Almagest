/** A map laid flat: the whole world, as wide as twice its height, north up and east to the right. Plain numbers in, plain pixels out; no page and no graphics card. */
import { shown } from '../../../engine/camera/observe/dark-matter-look';
import { NUMBER_RAMPS } from '../../../engine/camera/observe/numbers/read';
import { cross, unit } from '../../../makers/land/noise';
import type { V3 } from '../../../core/light/sunlight';
import { eastOf } from '../living/globe';
import { atOnce } from '../../../makers/galaxy/slices';
import type { Scale, WorldMap } from './record';

const DEG = Math.PI / 180;
export type Colour = readonly [number, number, number];
/** Ten even steps: one reads a step off the scale, not a shade. */
export const STEPS = 10;
/** Told apart by everybody, also in grey as far as eight can be (Okabe and Ito 2008). */
const KINDS: readonly Colour[] = [[.34, .71, .91], [.9, .62, 0], [0, .62, .45], [.94, .89, .26], [0, .45, .7], [.84, .37, 0], [.8, .47, .65], [.75, .75, .75]];
/** Where there is no number: land, and sea. */
export const NONE: readonly [Colour, Colour] = [[.17, .19, .2], [.07, .09, .11]];
export const pack = (c: Colour) => (255 << 24 | Math.round(255 * c[2]) << 16 | Math.round(255 * c[1]) << 8 | Math.round(255 * c[0])) >>> 0;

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

/** `plain`: longitude across and latitude down. `poles`: the half round each pole as a disc of true areas (Lambert), north at the left, both with the first meridian towards each other's outer edge below and above. */
export type Laying = 'plain' | 'poles';
/** The place under a point, and the point of a place, on either; null beside the discs. */
export function placeAt(x: number, y: number, how: Laying = 'plain'): { lat: number; lon: number } | null {
  if (how === 'plain') return underPoint(x, y);
  const north = x < .5, X = 4 * (x - (north ? .25 : .75)), Y = 2 * (y - .5), r = Math.hypot(X, Y); if (r > 1) return null;
  const lat = 90 - 2 * Math.asin(r / Math.SQRT2) / DEG, lon = Math.atan2(X, north ? Y : -Y) / DEG; return { lat: north ? lat : -lat, lon };
}
export function pointAt(lat: number, lon: number, how: Laying = 'plain'): [number, number] {
  if (how === 'plain') return pointOf(lat, lon);
  const north = lat >= 0, r = Math.SQRT2 * Math.sin((90 - Math.abs(lat)) / 2 * DEG), X = r * Math.sin(lon * DEG), Y = r * Math.cos(lon * DEG); return [(north ? .25 : .75) + X / 4, .5 + (north ? Y : -Y) / 2];
}

/** `sea`: whether a place is under the sea; its edge is drawn as a line. Dots beside the discs are 0. */
export const flat = (map: WorldMap, w: number, h: number, sea?: (d: V3) => boolean, at = map.along?.first, how: Laying = 'plain') => atOnce(flatSlices(map, w, h, sea, at, how));
/** The same, with places to stop: a large one of a map that is slow to read takes a second. */
export function* flatSlices(map: WorldMap, w: number, h: number, sea?: (d: V3) => boolean, at = map.along?.first, how: Laying = 'plain'): Generator<void, Uint32Array<ArrayBuffer>> {
  const out = new Uint32Array(w * h), colours = coloursOf(map.scale).map(pack), none = NONE.map(pack), under = new Uint8Array(w * h), lines = !!map.courses, plain = how === 'plain';
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = placeAt((x + .5) / w, (y + .5) / h, how); if (!p) continue;
      const d = toward(p.lat, p.lon), o = y * w + x, wet = !!sea?.(d); under[o] = Number(wet);
      const k = lines ? -1 : stepOf(map.scale, map.read(d, at)); out[o] = k < 0 ? none[Number(wet)]! : colours[k]!;
    }
    if (y % 4 === 3) yield;
  }
  if (sea) {
    // White on dark and black on light, so that it shows on any colour; grey under arrows, which are white.
    const light = (c: number) => .3 * (c & 255) + .59 * (c >> 8 & 255) + .11 * (c >> 16 & 255) > 120, was = out.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * w + x; if (under[o] || !was[o]) continue; const beside = under[y * w + (plain ? (x + 1) % w : Math.min(w - 1, x + 1))]! || under[y * w + (plain ? (x + w - 1) % w : Math.max(0, x - 1))]! || y + 1 < h && under[o + w]! || y && under[o - w]!; if (beside) out[o] = light(was[o]!) ? 0xff13100b : map.way ? 0xffa89f9a : 0xffffffff; }
  }
  lay(map, w, h, out, colours, how); return out;
}
/** Every dot on the way between two places, shares of the map's width and height counted in dots. Over the edge of a plain map it goes out and comes in again; from one disc to the other there is none. */
function between(from: V3, to: V3, w: number, h: number, how: Laying, dot: (x: number, y: number) => void): void {
  const a = placeOf(from), b = placeOf(to); if (how === 'poles' && a.lat >= 0 !== b.lat >= 0) return;
  const [x0, y0] = pointAt(a.lat, a.lon, how), [x1, y1] = pointAt(b.lat, b.lon, how); let dx = x1 - x0; if (how === 'plain') { if (dx > .5) dx -= 1; if (dx < -.5) dx += 1; }
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx) * w, Math.abs(y1 - y0) * h)));
  for (let i = 0; i <= n; i++) dot((Math.floor((x0 + dx * i / n) * w) % w + w) % w, Math.min(h - 1, Math.max(0, Math.floor((y0 + (y1 - y0) * i / n) * h))));
}
/** The courses of a map into a picture of this size: in the colours of their numbers, or all in one, over the map of something else. */
export function lay(map: WorldMap, w: number, h: number, out: Uint32Array, colours: readonly number[] | number, how: Laying = 'plain'): void {
  // Over another map only the greater half of the scale: all of them would hide it.
  const least = typeof colours === 'number' ? stepsOf(map.scale) / 2 : 0;
  if (map.courses) for (const c of map.courses()) {
    const k = stepOf(map.scale, c.value); if (k < least) continue;
    // The greater river stays on top where two share a dot.
    between(c.from, c.to, w, h, how, (x, y) => { const o = y * w + x; if (typeof colours === 'number') out[o] = colours; else if (colours.indexOf(out[o]!) < k) out[o] = colours[k]!; });
  }
}
/** Lines by kind and single places, each dark at its edge. `first`: how many kinds other maps have taken of the colours. */
export function marks(map: WorldMap, step: number, first: number, colours: readonly number[], dark: number, w: number, h: number, put: (x: number, y: number, c: number) => void, how: Laying = 'plain'): void {
  const inside = (x: number, y: number, c: number) => { if (x >= 0 && y >= 0 && x < w && y < h) put(x, y, c); }, colour = (k: number) => colours[(first + k) % colours.length]!;
  const line = (a: V3, b: V3, c: number, wide: number) => between(a, b, w, h, how, (x, y) => { for (let j = -wide; j <= wide; j++) for (let k = -wide; k <= wide; k++) inside(x + j, y + k, c); });
  const edges = [...map.edges?.all(step) ?? []]; for (const e of edges) line(e.from, e.to, dark, 1); for (const e of edges) line(e.from, e.to, colour(e.kind), 0);
  for (const s of map.spots?.all(step) ?? []) {
    const c = colour((map.edges?.names.length ?? 0) + s.kind), wide = (s.wide ?? 0) * h / Math.PI;
    if (wide < 2) { const p = placeOf(s.at), [x, y] = pointAt(p.lat, p.lon, how); for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) inside(Math.floor(x * w) + j, Math.floor(y * h) + k, Math.abs(j) < 2 && Math.abs(k) < 2 ? c : dark); continue; }
    const e = eastOf(s.at), q = cross(s.at, e), n = Math.max(8, Math.ceil(wide * 2)), ring = Array.from({ length: n + 1 }, (_, i): V3 => { const a = 2 * Math.PI * i / n, r = Math.sin(s.wide!), up = Math.cos(s.wide!); return unit([0, 1, 2].map(k => s.at[k]! * up + r * (e[k]! * Math.cos(a) + q[k]! * Math.sin(a))) as V3); });
    for (let i = 0; i < n; i++) line(ring[i]!, ring[i + 1]!, c, 0);
  }
}
/** Arrows of a map that has a way: each a foot and a head, in shares of the map, `long` its greatest length in shares of the width. Even over the map, none at the very poles. */
export function arrows(map: WorldMap, across: number, long: number, at = map.along?.first, how: Laying = 'plain'): { from: [number, number]; to: [number, number] }[] {
  const most = map.fastest ?? (map.scale.of === 'amount' ? map.scale.high : 0); if (!map.way || !(most > 0)) return [];
  const out: { from: [number, number]; to: [number, number] }[] = [], down = Math.round(across / 2);
  for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) {
    const x = (i + .5) / across, y = (j + .5) / down, p = placeAt(x, y, how); if (!p) continue;
    const { lat, lon } = p, [e, n] = map.way(toward(lat, lon), at), l = Math.hypot(e, n); if (!(l > 0) || Math.abs(lat) > (how === 'plain' ? 82 : 88)) continue;
    const k = long * Math.min(1, .35 + .65 * l / most) / l; // On a disc the way turns with the meridian: a short step over the ground shows where it goes.
    if (how === 'poles') { const s = .5 / l, [X, Y] = pointAt(Math.sign(lat) * Math.min(89.9, Math.max(.01, Math.sign(lat) * (lat + n * s))), lon + e * s / Math.cos(lat * DEG), how), u = X - x, v = (Y - y) / 2, q = k * l / Math.max(Math.hypot(u, v), 1e-9); out.push({ from: [x - q * u / 2, y - q * v], to: [x + q * u / 2, y + q * v] }); continue; }
    out.push({ from: [x - k * e / 2, y + k * n], to: [x + k * e / 2, y - k * n] });
  }
  return out;
}
