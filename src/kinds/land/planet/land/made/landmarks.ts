import { CELLS, direction, finestLevel, nodeAt, texelM } from '../../../../../core/math/geometry/cube';
import { dot, scale, unit } from '../../../../../makers/land/terrain/noise';
import { reliefOf, sheet, world, type Land } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { LAKE, REACH } from '../../../../../makers/land/planet-sites/living/globe';
import { wet } from '../../../../../makers/land/planet-sites/living/record';
import { directionOfRiver } from '../../../../../makers/land/waters/rivers/inland';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';

export type MarkKind = 'peak' | 'sea' | 'land' | 'island' | 'crater' | 'lake' | 'river';
export interface Landmark { kind: MarkKind; lat: number; lon: number; size: number }
const MOST: Record<Exclude<MarkKind, 'land'>, number> = { sea: 5, crater: 7, peak: 6, island: 4, lake: 3, river: 3 };
const ISLAND_KM = 1000;
const LEVEL = 1, N = CELLS * 2 ** LEVEL, DEG = 180 / Math.PI;

const placed = (d: Vector3) => ({ lat: Math.asin(Math.max(-1, Math.min(1, d[2]))) * DEG, lon: Math.atan2(d[1], d[0]) * DEG });
function spread<T extends { d: Vector3; size: number }>(all: T[], most: number, apart: number): T[] {
  const out: T[] = []; for (const x of all.sort((a, b) => b.size - a.size)) { if (out.length >= most) break; if (out.every(o => dot(o.d, x.d) < apart)) out.push(x); } return out;
}

export function landmarks(land: Land, radiusM: number): Landmark[] {
  const w = world(land, radiusM), W = N + 1, n = 6 * N * N, h = new Float32Array(n), at: Vector3[] = new Array(n), km = radiusM / 1e3, out: Landmark[] = [];
  for (let f = 0; f < 6; f++) { const s = reliefOf(sheet(w, f, LEVEL, 0, 0, W, W)); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = j * W + i, k = (f * N + j) * N + i; h[k] = (s[o]! + s[o + 1]! + s[o + W]! + s[o + W + 1]!) / 4; at[k] = direction(f, nodeAt(LEVEL, i + .5), nodeAt(LEVEL, j + .5)); } }
  const index = new Map<string, number>(), key = (d: Vector3) => { const a = d.map(Math.abs), x = a[0]! >= a[1]! && a[0]! >= a[2]! ? 0 : a[1]! >= a[2]! ? 1 : 2, m = a[x]!; return [2 * x + Number(d[x]! < 0), Math.min(N - 1, Math.floor((d[(x + 1) % 3]! / m + 1) * N / 2)), Math.min(N - 1, Math.floor((d[(x + 2) % 3]! / m + 1) * N / 2))].join(); };
  at.forEach((d, k) => index.set(key(d), k));
  const step = 2 / N, beside = (k: number): number[] => {
    const i = k % N, j = Math.floor(k / N) % N; if (i > 0 && j > 0 && i < N - 1 && j < N - 1) return [k - 1, k + 1, k - N, k + N];
    const f = Math.floor(k / N / N), u = nodeAt(LEVEL, i + .5), v = nodeAt(LEVEL, j + .5); return [[-step, 0], [step, 0], [0, -step], [0, step]].map(([a, b]) => index.get(key(direction(f, u + a!, v + b!)))!).filter(x => x !== undefined && x !== k);
  };
  const add = (kind: MarkKind, l: { d: Vector3; size: number }[]) => { for (const x of l) out.push({ kind, ...placed(x.d), size: Number(x.size.toPrecision(3)) }); };
  const planet = land.planet, water = !!planet && !planet.giant && wet(planet), cell = (d: Vector3) => { const m = Math.max(...d.map(Math.abs)); return 4 / N / N * m ** 3 * km * km; };
  if (water) {
    const group = new Int32Array(n).fill(-1), all: { sea: boolean; size: number; d: Vector3; area: number }[] = [];
    for (let k = 0; k < n; k++) {
      if (group[k]! >= 0) continue;
      const sea = h[k]! < 0, g = all.length, list = [k]; group[k] = g; let area = 0; const mid: Vector3 = [0, 0, 0];
      for (let q = 0; q < list.length; q++) { const c = list[q]!, a = cell(at[c]!); area += a; for (let x = 0; x < 3; x++) mid[x]! += at[c]![x]! * a; for (const b of beside(c)) if (group[b]! < 0 && (h[b]! < 0) === sea) { group[b] = g; list.push(b); } }
      let best = k, near = -Infinity; for (const c of list) { const v = dot(at[c]!, mid); if (v > near) { near = v; best = c; } }
      all.push({ sea, area, size: 2 * Math.sqrt(area / Math.PI), d: at[best]! });
    }
    const ball = 4 * Math.PI * km * km, seas = all.filter(x => x.sea && x.area > ball * 2e-4), lands = all.filter(x => !x.sea).sort((a, b) => b.area - a.area);
    add('sea', spread(seas, MOST.sea, 1)); add('island', spread(lands.slice(1).filter(x => x.area > ball * 2e-5 && x.area < ball * .02), MOST.island, .97)); for (const m of out) if (m.kind === 'island' && m.size > ISLAND_KM) m.kind = 'land';
  }
  if (w.basins?.length) add('crater', spread(w.basins.filter(k => k.left > .15).map(k => ({ d: unit(k.c), size: 2 * k.R / 1e3 })), MOST.crater, .97));
  const mean = h.reduce((a, b) => a + b, 0) / n, over = Math.max(water ? 0 : -Infinity, mean), tops: { d: Vector3; size: number; k: number }[] = [];
  for (let k = 0; k < n; k++) if (h[k]! > over && beside(k).every(b => h[b]! <= h[k]!)) tops.push({ d: at[k]!, size: h[k]! / 1e3, k });
  const F = 8, summit = (k: number) => {
    const f = Math.floor(k / N / N), i = Math.max(0, (k % N - 1) * F), j = Math.max(0, (Math.floor(k / N) % N - 1) * F), m = Math.min(3 * F, N * F - Math.max(i, j)) + 1, s = reliefOf(sheet(w, f, LEVEL + 3, i, j, m, m)); let best = 0;
    for (let q = 1; q < s.length; q++) if (s[q]! > s[best]!) best = q;
    return { d: direction(f, nodeAt(LEVEL + 3, i + best % m), nodeAt(LEVEL + 3, j + Math.floor(best / m))), size: s[best]! / 1e3 };
  };
  const high = spread(spread(tops, 2 * MOST.peak, Math.cos(.16)).map(x => summit(x.k)), MOST.peak, Math.cos(.16)); add('peak', high.filter(x => x.size > (over / 1e3) + .35 * ((high[0]?.size ?? 0) - over / 1e3)));
  const living = w.living;
  if (living && water) {
    const { globe: g } = living;
    const lakes: { d: Vector3; size: number }[] = [], mouths: { d: Vector3; size: number }[] = [];
    for (let k = 0; k + LAKE <= g.lakes.length; k += LAKE) lakes.push({ d: [g.lakes[k]!, g.lakes[k + 1]!, g.lakes[k + 2]!], size: 2 * g.lakes[k + 3]! / 1e3 });
    for (let k = 0; k + REACH <= g.rivers.length; k += REACH) if (g.rivers[k + 7]! <= 1) mouths.push({ d: [g.rivers[k + 3]!, g.rivers[k + 4]!, g.rivers[k + 5]!], size: g.rivers[k + 9]! });
    add('lake', spread(lakes, MOST.lake, .995));
    const footprintM = texelM(radiusM, finestLevel(radiusM));
    add('river', spread(mouths, MOST.river, .97).map(({ d, size }) => ({
      d: directionOfRiver(scale(unit(d), radiusM), footprintM, radiusM, living.planet.seed, footprintM / 4),
      size,
    })));
  }
  return out;
}
