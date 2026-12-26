/**
 * A piece of land made by hand put into a world: a place of cloud/ground-close or of living-ground, each by its own maker, whole (src/makers/ground/makers.ts). The pages of the ground hold it like all
 * other ground, so ray, shadow, horizon and levels are the same. Its colours are the maker's own three; they go into the page instead of the shares of soils.
 */
import { GROUND, isRiver } from '../../../makers/ground/core';
import { broadAt, deepAt, fullAt, hiddenAt, makerHere, reachOf, type Maker } from '../../../makers/ground/makers';
import type { AlienView } from '../../../makers/alien/places';
import { alienGlobe } from '../../../makers/alien/globe';
import type { RockPlace } from '../../../makers/alien/rock-world';
import type { IsleView } from '../../../makers/alien-seas/isles';
import type { SeaView } from '../../../makers/alien-seas/places';
import { inFrame, standing } from '../../../engine/stand';
import type { V3 } from '../../../core/sunlight';
import { mix, smooth } from '../../../makers/land/noise';
import { g2 } from '../../../makers/land/lava-places/noise';
import { PAINTED, PAINT_UM } from './paint';
import { wideOf, type Strewn } from './strewn';

export { PAINTED, PAINT_UM };

/** `at`: its middle, on the ground's cube (face, u, v); `heading`: radians its axes are turned (engine/stand.ts). */
export interface PlacedLand { maker: Maker; /** Bare hills of that height, m, that stand round it from some 5 km on, on level land (cloud/planet-effects, places.rs, hills). */ hillsM?: number; /** Its rock and earth are wet, by weather, 0 to 1 (cloud/planet-effects, places.rs, wetrock). */ wetRock?: number; /** What hangs in the air over it, by the state of an old picture (src/makers/ground/effects). */ effect?: string; at: [face: number, u: number, v: number]; heading: number; /** Of its own zero over the globe, m, where that is kept; left out: as high as the land round its middle. */ level?: number; /** An old alien world's place (src/makers/alien): which of its pictures its things are set out for. */ alien?: AlienView; /** A place of the dark world of dense air (src/makers/alien/rock-world.ts). */ rock?: RockPlace; /** A view of islands that float on this sea (src/makers/alien-seas/isles.ts). */ isle?: IsleView; /** An alien sea (src/makers/alien-seas/places.ts): one is under its water, and sees its floor. */ sea?: SeaView; /** The place lies on the floor of a sea, and is seen from there: its ground is made fine however deep it is. */ bed?: true }
/** Pages with wider texels show too little of a place to be painted, m. */
export const WIDEST_PAINT_M = 400;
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
export const waitsForPlace = (land: { place?: PlacedLand; strewn?: Strewn }, onHere?: () => void): boolean => [land.place?.maker, land.strewn && wideOf(land.strewn)].filter(m => m && !makerHere(m, onHere)).length > 0;

/** Depth of water, m, as the pages of a living planet keep it (kinds/planet/living/relief.ts LivingSheet): to 0.5 the share of ground under it, on to 1 the root of its depth over 60 m. */
export const waterCode = (m: number): number => m <= 0 ? 0 : m < 0.03 ? m / 0.06 : 0.5 + 0.5 * Math.sqrt(Math.min(m / 60, 1));

/** The whole globe that a place stands on, where its maker told that too: height, m, and colour at a direction, for samples `fp` radii wide. */
const globeOf = (p: PlacedLand, l: Lie) => { const g = p.alien && alienGlobe(p.alien.id); return g ? (d: V3, fp: number) => g([dot(d, l.x), dot(d, l.y), dot(d, l.mid)], fp) : null; };
/** Of hills one high (places.rs, hill). */
function hillAt(x: number, y: number): number { const k = smooth(5200, 8200, Math.hypot(x, y) + 900 * g2(x / 1500, y / 1500, 801)); return k <= 0 ? 0 : k * Math.max(0, 0.55 + 0.8 * g2(x / 1900, y / 1900, 802) + 0.4 * (1 - 2 * Math.abs(g2(x / 700, y / 700, 803))) + 0.16 * g2(x / 210, y / 210, 804) + 0.08 * g2(x / 70, y / 70, 805)); }
/** Raises the broad heights `h` (m) at directions `at` to the place, whose own level is `level` m. The land's rivers and lakes (`water`) stay out of it; it has its own. */
export function broaden(p: PlacedLand, l: Lie, level: number, radiusM: number, n: number, at: (i: number) => V3, h: Float64Array, water?: Float32Array): void {
  const globe = globeOf(p, l);
  if (globe) { const a = at(0), b = n > 1 ? at(1) : a, fp = Math.max(1e-7, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); for (let i = 0; i < n; i++) { h[i] = globe(at(i), fp).h; if (water) water[i] = 0; } }
  if (p.hillsM) for (let i = 0; i < n; i++) { const d = at(i), x = dot(d, l.x) * radiusM, y = dot(d, l.y) * radiusM, k = dot(d, l.mid) > 0 ? smooth(16000, 12000, Math.hypot(x, y)) : 0; if (k > 0) { h[i] = mix(h[i]!, level + p.hillsM * hillAt(x, y), k); if (water) water[i] = 0; } }
  const which: number[] = [], share: number[] = [], points: number[] = [];
  for (let i = 0; i < n; i++) { const q = onPlace(l, at(i), radiusM); if (q.share > 0) { which.push(i); share.push(q.share); points.push(q.x, q.y); } }
  if (!which.length) return;
  const z = broadAt(p.maker, points), deep = water && deepAt(p.maker, points);
  which.forEach((i, k) => { h[i] = mix(h[i]!, level + z[k]!, share[k]!); if (water) water[i] = water[i]! * (1 - share[k]!) + (share[k]! > 0.5 ? waterCode(deep?.[k] ?? 0) : 0); });
}
/** The place's ground in all its detail: height and three colours at each direction, and how much of it is the place's. */
export function paint(p: PlacedLand, l: Lie, level: number, radiusM: number, texel: number, n: number, at: (i: number) => V3, wet = false): { share: Float32Array; h: Float64Array; sent: Float32Array; way: Uint8Array; water: Float32Array; /** Share of the sky that its trees hide. */ hidden?: Float32Array } {
  const out: ReturnType<typeof paint> = { share: new Float32Array(n), h: new Float64Array(n), sent: new Float32Array(3 * n), way: new Uint8Array(n), water: new Float32Array(n) }, which: number[] = [], points: number[] = [];
  for (let i = 0; i < n; i++) { const q = onPlace(l, at(i), radiusM); if (q.share > 0) { which.push(i); out.share[i] = q.share; points.push(q.x, q.y); } }
  const globe = globeOf(p, l), whole = globe && Array.from({ length: n }, (_, i) => out.share[i]! < 1 ? globe(at(i), texel / radiusM) : null);
  const under = () => { whole?.forEach((s, i) => { if (!s) return; const k = out.share[i]!; out.h[i] = mix(s.h, out.h[i]!, k); for (let c = 0; c < 3; c++) out.sent[3 * i + c] = mix(s.c[c]!, out.sent[3 * i + c]!, k); if (k < 0.5) out.water[i] = 0; out.share[i] = 1; }); return out; };
  if (!which.length) return under();
  // Only a living planet draws water: elsewhere its bed is dry.
  const trees = wet ? hiddenAt(p.maker, points, texel) : null; if (trees) { const all = out.hidden = new Float32Array(n); which.forEach((i, k) => { all[i] = trees[k]!; }); }
  const g = fullAt(p.maker, points, texel), own = isRiver(p.maker), deep = wet && !own ? deepAt(p.maker, points) : null;
  // Wet earth is darker (paint.rs, wetter; places.rs, lay).
  const damp = 0.9 * (p.wetRock ?? 0), darker = (r: number) => r + (r / (1.777 * (1 - r) + r) - r) * damp;
  which.forEach((i, k) => { const o = GROUND * k; out.h[i] = level + g[o]!; for (let c = 0; c < 3; c++) out.sent[3 * i + c] = darker(g[o + 1 + c]!); out.way[i] = g[o + 5]!; if (deep && deep[k]! > 0) { out.water[i] = waterCode(deep[k]!); out.h[i]! += deep[k]!; } if (own && wet) out.water[i] = g[o + 6]! > 0 ? Math.max(waterCode(g[o + 6]!), 0.5) : 0.5 * g[o + 7]!; });
  return under();
}
/** Whether a place is painted at texels this wide: far off it is too small to be seen, but not a whole globe. */
export const paints = (p: PlacedLand, texel: number): boolean => texel < WIDEST_PAINT_M || !!p.alien && !!alienGlobe(p.alien.id);
/** How much of the light of each of the three colours a band sees: straight between them, held on beyond. */
export function paintIn(um: number): [number, number, number] {
  const [r, g, b] = PAINT_UM, t = um >= g ? Math.min((um - g) / (r - g), 1) : Math.min((g - um) / (g - b), 1);
  return um >= g ? [t, 1 - t, 0] : [0, 1 - t, t];
}
