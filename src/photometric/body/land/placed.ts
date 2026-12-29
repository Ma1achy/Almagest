/**
 * A piece of land made by hand put into a world: a place of cloud/ground-close or of living-ground, each by its own maker, whole (src/ground/makers.ts). The pages of the ground hold it like all
 * other ground, so ray, shadow, horizon and levels are the same. Its colours are the maker's own three; they go into the page instead of the shares of soils.
 */
import { GROUND } from '../../../ground/core';
import { broadAt, deepAt, fullAt, makerHere, reachOf, type Maker } from '../../../ground/makers';
import type { AlienView } from '../../../alien/places';
import type { RockPlace } from '../../../alien/rock-world';
import { inFrame, standing } from '../../../engine/stand';
import type { V3 } from '../light';
import { mix, smooth } from './noise';

/** `at`: its middle, on the ground's cube (face, u, v); `heading`: radians its axes are turned (engine/stand.ts). */
export interface PlacedLand { maker: Maker; at: [face: number, u: number, v: number]; heading: number; /** An old alien world's place (src/alien): which of its pictures its things are set out for. */ alien?: AlienView; /** A place of the dark world of dense air (src/alien/rock-world.ts). */ rock?: RockPlace }
/** Number a page gives as its first substance when its shares are colours: at 610, 550 and 465 nm, square roots, and what the ground is over 8. */
export const PAINTED = 254;
/** Pages with wider texels show too little of a place to be painted, m. */
export const WIDEST_PAINT_M = 400;
/** The wavelengths of its colours, um. */
export const PAINT_UM = [0.61, 0.55, 0.465] as const;

/** Where a place lies: its middle, and its axes on the ground's. */
export interface Lie { mid: V3; x: V3; y: V3; reachM: number }
export function lieOf(p: PlacedLand, direction: (face: number, u: number, v: number) => V3): Lie {
  const mid = direction(...p.at), turn = standing(mid, p.heading);
  return { mid, x: [...inFrame(turn, [1, 0, 0])] as V3, y: [...inFrame(turn, [0, 1, 0])] as V3, reachM: 0.96 * reachOf(p.maker) };
}
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Metres along the place's axes, and how much of the ground is the place's: 1 in it, 0 past its reach. */
export function onPlace(l: Lie, d: V3, radiusM: number): { x: number; y: number; share: number } {
  if (dot(d, l.mid) <= 0) return { x: 0, y: 0, share: 0 };
  const x = dot(d, l.x) * radiusM, y = dot(d, l.y) * radiusM;
  return { x, y, share: smooth(l.reachM, 0.8 * l.reachM, Math.hypot(x, y)) };
}
/** Waits for the maker on the page's own thread; `onHere` when it has come. */
export const waitsForPlace = (land: { place?: PlacedLand }, onHere?: () => void): boolean => !!land.place && !makerHere(land.place.maker, onHere);

/** Depth of water, m, as the pages of a living planet keep it (living/relief.ts LivingSheet): to 0.5 the share of ground under it, on to 1 the root of its depth over 60 m. */
export const waterCode = (m: number): number => m <= 0 ? 0 : m < 0.03 ? m / 0.06 : 0.5 + 0.5 * Math.sqrt(Math.min(m / 60, 1));

/** Raises the broad heights `h` (m) at directions `at` to the place, whose own level is `level` m. The land's rivers and lakes (`water`) stay out of it; it has its own. */
export function broaden(p: PlacedLand, l: Lie, level: number, radiusM: number, n: number, at: (i: number) => V3, h: Float64Array, water?: Float32Array): void {
  const which: number[] = [], share: number[] = [], points: number[] = [];
  for (let i = 0; i < n; i++) { const q = onPlace(l, at(i), radiusM); if (q.share > 0) { which.push(i); share.push(q.share); points.push(q.x, q.y); } }
  if (!which.length) return;
  const z = broadAt(p.maker, points), deep = water && deepAt(p.maker, points);
  which.forEach((i, k) => { h[i] = mix(h[i]!, level + z[k]!, share[k]!); if (water) water[i] = water[i]! * (1 - share[k]!) + (share[k]! > 0.5 ? waterCode(deep?.[k] ?? 0) : 0); });
}
/** The place's ground in all its detail: height and three colours at each direction, and how much of it is the place's. */
export function paint(p: PlacedLand, l: Lie, level: number, radiusM: number, texel: number, n: number, at: (i: number) => V3, wet = false): { share: Float32Array; h: Float64Array; sent: Float32Array; way: Uint8Array; water: Float32Array } {
  const out = { share: new Float32Array(n), h: new Float64Array(n), sent: new Float32Array(3 * n), way: new Uint8Array(n), water: new Float32Array(n) }, which: number[] = [], points: number[] = [];
  for (let i = 0; i < n; i++) { const q = onPlace(l, at(i), radiusM); if (q.share > 0) { which.push(i); out.share[i] = q.share; points.push(q.x, q.y); } }
  if (!which.length) return out;
  // Only a living planet draws water: elsewhere its bed is dry.
  const g = fullAt(p.maker, points, texel), deep = wet ? deepAt(p.maker, points) : null;
  which.forEach((i, k) => { const o = GROUND * k; out.h[i] = level + g[o]!; for (let c = 0; c < 3; c++) out.sent[3 * i + c] = g[o + 1 + c]!; out.way[i] = g[o + 5]!; if (deep && deep[k]! > 0) { out.water[i] = waterCode(deep[k]!); out.h[i]! += deep[k]!; } });
  return out;
}
/** How much of the light of each of the three colours a band sees: straight between them, held on beyond. */
export function paintIn(um: number): [number, number, number] {
  const [r, g, b] = PAINT_UM, t = um >= g ? Math.min((um - g) / (r - g), 1) : Math.min((g - um) / (g - b), 1);
  return um >= g ? [t, 1 - t, 0] : [0, 1 - t, t];
}
