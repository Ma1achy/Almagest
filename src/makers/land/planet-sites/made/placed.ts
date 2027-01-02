// source: cloud/ground-close, living-ground (src/makers/land/local-ground)
import { GROUND, isRiver } from '../../local-ground/core';
import type { Maker } from '../../local-ground/makers';
import type { AlienView } from '../../../life/alien/sites/index';
import type { RockPlace } from '../../../life/alien/rock-world/index';
import type { IsleView } from '../../../life/alien-seas/isles';
import type { SeaView } from '../../../life/alien-seas/places';
import { inFrame, standing } from '../../../../core/physics/frames/stand';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { mix, smooth } from '../../terrain/noise';
import { gradientNoise2D } from '../../terrain/lava-places/noise';
import { PAINTED, PAINT_UM } from '../land/paint';
import { groundHere } from '../../local-ground/core';
import { makersOfPlaces, placeHere } from './designed';
import { wideOf, type Strewn } from './strewn';
import { onPlace, type Lie } from '../site-place';

export { PAINTED, PAINT_UM };
export { paintIn } from '../../../../core/physics/matter/substances/paint';

export interface PlacedLand {
  maker: Maker;
  /* source: cloud/planet-effects places.rs (hills) */ hillsM?: number;
  /* source: cloud/planet-effects places.rs (wetrock); 0..1 */ wetRock?: number;
  effect?: string;
  at: [face: number, u: number, v: number];
  heading: number;
  level?: number;
  alien?: AlienView;
  rock?: RockPlace;
  isle?: IsleView;
  sea?: SeaView;
  bed?: true;
}
export const WIDEST_PAINT_M = 400;
export function lieOf(p: PlacedLand, direction: (face: number, u: number, v: number) => Vector3): Lie {
  const mid = direction(...p.at), turn = standing(mid, p.heading);
  return { mid, x: [...inFrame(turn, [1, 0, 0])] as Vector3, y: [...inFrame(turn, [0, 1, 0])] as Vector3, reachM: 0.96 * makersOfPlaces().reachOf(p.maker) };
}
const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const waitsForPlace = (land: { place?: PlacedLand; strewn?: Strewn }, onHere?: () => void): boolean => [!!land.place && !placeHere(land.place.maker, onHere), !!land.strewn && !groundHere(onHere, wideOf(land.strewn))].includes(true);

export const waterCode = (depthM: number): number => depthM <= 0 ? 0 : depthM < 0.03 ? depthM / 0.06 : 0.5 + 0.5 * Math.sqrt(Math.min(depthM / 60, 1));

const globeOf = (p: PlacedLand, l: Lie) => {
  const g = p.alien && makersOfPlaces().alienGlobe(p.alien.id);
  return g ? (d: Vector3, fp: number) => g([dot(d, l.x), dot(d, l.y), dot(d, l.mid)], fp) : null;
};
function hillAt(x: number, y: number): number {
  const k = smooth(5200, 8200, Math.hypot(x, y) + 900 * gradientNoise2D(x / 1500, y / 1500, 801));
  if (k <= 0) return 0;
  return k * Math.max(
    0,
    0.55 + 0.8 * gradientNoise2D(x / 1900, y / 1900, 802)
      + 0.4 * (1 - 2 * Math.abs(gradientNoise2D(x / 700, y / 700, 803)))
      + 0.16 * gradientNoise2D(x / 210, y / 210, 804)
      + 0.08 * gradientNoise2D(x / 70, y / 70, 805),
  );
}
export function placeHeightM(p: PlacedLand, { lie, level }: { readonly lie: Lie; readonly level: number }, d: Vector3, radiusM: number): number {
  return level + makersOfPlaces().broadAt(p.maker, [dot(d, lie.x) * radiusM, dot(d, lie.y) * radiusM])[0]!;
}
export function broaden(p: PlacedLand, l: Lie, level: number, radiusM: number, n: number, at: (i: number) => Vector3, h: Float64Array, water?: Float32Array): void {
  const globe = globeOf(p, l);
  if (globe) { const a = at(0), b = n > 1 ? at(1) : a, fp = Math.max(1e-7, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); for (let i = 0; i < n; i++) { h[i] = globe(at(i), fp).h; if (water) water[i] = 0; } }
  if (p.hillsM) for (let i = 0; i < n; i++) { const d = at(i), x = dot(d, l.x) * radiusM, y = dot(d, l.y) * radiusM, k = dot(d, l.mid) > 0 ? smooth(16000, 12000, Math.hypot(x, y)) : 0; if (k > 0) { h[i] = mix(h[i]!, level + p.hillsM * hillAt(x, y), k); if (water) water[i] = 0; } }
  const which: number[] = [], share: number[] = [], points: number[] = [];
  for (let i = 0; i < n; i++) { const q = onPlace(l, at(i), radiusM); if (q.share > 0) { which.push(i); share.push(q.share); points.push(q.x, q.y); } }
  if (!which.length) return;
  const z = makersOfPlaces().broadAt(p.maker, points), deep = (water || p.bed) && makersOfPlaces().deepAt(p.maker, points), lies = p.bed ? deep : null;
  which.forEach((i, k) => { h[i] = mix(h[i]!, level + z[k]! - (lies?.[k] ?? 0), share[k]!); if (water) water[i] = water[i]! * (1 - share[k]!) + (share[k]! > 0.5 && !p.bed ? waterCode(deep?.[k] ?? 0) : 0); });
}
export function paint(p: PlacedLand, l: Lie, level: number, radiusM: number, texel: number, n: number, at: (i: number) => Vector3, wet = false, heightOnly = false): { share: Float32Array; h: Float64Array; sent: Float32Array; way: Uint8Array; water: Float32Array;   hidden?: Float32Array } {
  const out: ReturnType<typeof paint> = { share: new Float32Array(n), h: new Float64Array(n), sent: new Float32Array(3 * n), way: new Uint8Array(n), water: new Float32Array(n) }, which: number[] = [], points: number[] = [];
  for (let i = 0; i < n; i++) { const q = onPlace(l, at(i), radiusM); if (q.share > 0) { which.push(i); out.share[i] = q.share; points.push(q.x, q.y); } }
  const globe = globeOf(p, l), whole = globe && Array.from({ length: n }, (_, i) => out.share[i]! < 1 ? globe(at(i), texel / radiusM) : null);
  const under = () => { whole?.forEach((s, i) => { if (!s) return; const k = out.share[i]!; out.h[i] = mix(s.h, out.h[i]!, k); for (let c = 0; c < 3; c++) out.sent[3 * i + c] = mix(s.c[c]!, out.sent[3 * i + c]!, k); if (k < 0.5) out.water[i] = 0; out.share[i] = 1; }); return out; };
  if (!which.length) return under();
  const trees = wet && !heightOnly ? makersOfPlaces().hiddenAt(p.maker, points, texel) : null; if (trees) { const all = out.hidden = new Float32Array(n); which.forEach((i, k) => { all[i] = trees[k]!; }); }
  const g = makersOfPlaces().fullAt(p.maker, points, texel, heightOnly), own = isRiver(p.maker), deep = wet && !own && !p.bed ? makersOfPlaces().deepAt(p.maker, points) : null;
  const damp = 0.9 * (p.wetRock ?? 0), darker = (r: number) => r + (r / (1.777 * (1 - r) + r) - r) * damp;
  which.forEach((i, k) => { const o = GROUND * k; out.h[i] = level + g[o]!; for (let c = 0; c < 3; c++) out.sent[3 * i + c] = darker(g[o + 1 + c]!); out.way[i] = g[o + 5]!; if (deep && deep[k]! > 0) { out.water[i] = waterCode(deep[k]!); out.h[i]! += deep[k]!; } if (own && wet) out.water[i] = g[o + 6]! > 0 ? Math.max(waterCode(g[o + 6]!), 0.5) : 0.5 * g[o + 7]!; });
  return under();
}
export const paints = (p: PlacedLand, texel: number): boolean => texel < WIDEST_PAINT_M || !!p.alien && !!makersOfPlaces().alienGlobe(p.alien.id);
