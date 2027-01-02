import * as det from '../../../../../core/math/det';
import { hash4 } from '../../../../land/terrain/noise';
import { TAU, type Vector3, noise, smooth, unit } from '../../kit';
import { SHEDS } from '../../herbs/litter';
import type { Species } from '../../growth/grow';
import { WANTS } from '../../places/place';
import { type Site, bell, u01 } from '../site';
import type { Stem, Stems } from './index';

// source: makers/life/flora/places/place.ts (last band 60-80 m omitted)
type Metres = number;
type Radians = number;
type UnitShare = number;
export const BANDS = [{ from: 0, to: 9, thin: 1 }, { from: 9, to: 26, thin: 2 }, { from: 26, to: 60, thin: 4 }] as const;
export interface Company {
  herbs: readonly string[];
  much?: Readonly<Record<string, number>>;
  more?: number;
  clear?: Metres;
}
export interface Sprout {
  x: Metres;
  y: Metres;
  z: Metres;
  up: Vector3;
  turn: Radians;
  size: number;
  // source: OURS, one plant stands for several of its kind far off: as high as one, and as much wider as it covers
  wide?: number;
  form: number;
  own: UnitShare;
}

export function* floor(site: Site, o: Company, light: (x: number, y: number) => number, eye: readonly [number, number], q: number, band: number, x0: number, y0: number, x1: number, y1: number, amount = 1): Iterable<Sprout> {
  const name = o.herbs[q]!, W = WANTS[name]!, few = W.n < 1.2, f = BANDS[band]!.thin, wide = few ? 1 : det.whole(Math.min(2.4, det.pow(f, 0.55)), 2), much = (o.more ?? 1) * (o.much?.[name] ?? 1), n = W.n * much / wide, d = 1 / Math.sqrt(n * 1.6), seed = site.seed;
  for (let j = Math.floor(y0 / d) - 1; j <= Math.ceil(y1 / d) + 1; j++) for (let i = Math.floor(x0 / d) - 1; i <= Math.ceil(x1 / d) + 1; i++) {
    const h = hash4(i, j, 300 + q * 7 + f, seed), x = (i + 1.2 * ((h & 1023) / 1023 - 0.5)) * d, y = (j + 1.2 * (((h >>> 10) & 1023) / 1023 - 0.5)) * d;
    if (x < x0 || x >= x1 || y < y0 || y >= y1 || det.hypot(x - eye[0], y - eye[1]) < (o.clear ?? 0) * (W.n > 20 ? 0.6 : 1)) continue;
    const u = hash4(j, i, 301 + q * 7 + f, seed), p = site.at(x, y);
    if (site.water !== undefined && (p.z < site.water - 0.02 && W.wet[0] < 0.97 || p.z < site.water - (name === 'water-lily' ? 1.3 : 0.7))) continue;
    if (name === 'water-lily') { if (site.water === undefined || p.z > site.water - 0.12) continue; p.z = site.water; p.gx = p.gy = 0; }
    const sl = det.hypot(p.gx, p.gy), k = bell((p.wet - W.wet[0]) / W.wet[1]) * bell((light(x, y) - W.light[0]) / W.light[1]) * bell((p.T - W.T[0]) / W.T[1]) * smooth(0, 0.22, p.soil) * smooth(1.6, 0.8, sl);
    const pt = smooth(-0.25, 0.4, noise(x / W.patch + q * 7.7, y / W.patch, q * 1.3, seed + 5) + 0.5 * noise(x / W.patch * 3.1, y / W.patch * 3.1 + q, q, seed + 6));
    if ((u & 65535) / 65535 > 0.625 * 1.6 * k * (0.12 + 0.88 * pt) * amount) continue;
    const nz = 1 / Math.sqrt(1 + sl * sl);
    yield { x, y, z: p.z - 0.004, up: unit([-p.gx * nz * 0.5, -p.gy * nz * 0.5, 1]), turn: (u >>> 8 & 4095) / 4095 * TAU, ...wide > 1 && { wide }, size: (W.s ?? 1) * (0.7 + 0.6 * ((u >>> 16) & 255) / 255) * (0.6 + 0.4 * smooth(0.05, 0.5, k)), form: h >>> 21 & 3, own: ((h >>> 23) & 255) / 255 };
  }
}

const own = (S: Species): string | null => (SHEDS as readonly string[]).includes(S.name) ? S.name : null;
// source: cloud/living-places, the litter search around a bed.
export const LITTER_TREE_REACH_M = 24;
export function* litter<L extends { x: number; y: number }>(
  site: Site,
  stems: Stems<L>,
  thick: number,
  x0: Metres,
  y0: Metres,
  x1: Metres,
  y1: Metres,
  whose = own,
): Iterable<Sprout & { tree: string }> {
  if (thick <= 0) return;
  const seed = site.seed, reachM = LITTER_TREE_REACH_M;
  const around = stems.in(x0 - reachM, y0 - reachM, x1 + reachM, y1 + reachM).filter(s => !s.bush);
  for (let j = Math.floor(y0) - 1; j <= y1; j++) for (let i = Math.floor(x0) - 1; i <= x1; i++) {
    const x = i + u01(i, j, 11, seed), y = j + u01(i, j, 12, seed);
    if (x < x0 || x >= x1 || y < y0 || y >= y1 || stems.light(i, j) > 0.92 - 0.3 * u01(i, j, 5, seed) && thick < 2) continue;
    let best: Stem | null = null, least = 1e9;
    for (const s of around) { const d = det.hypot(s.x - i, s.y - j) / (s.R + 1) * (0.7 + 0.6 * u01(i, j, s.id & 255, seed)); if (d < least) { least = d; best = s; } }
    if (!best || least > 1.5 && thick < 2) continue;
    const tree = whose(best.S);
    if (!tree) continue;
    const p = site.at(x, y);
    yield { x, y, z: p.z, up: unit([-p.gx, -p.gy, 1]), turn: u01(i, j, 13, seed) * TAU, size: 1, form: hash4(i, j, 3, seed) % 3, own: u01(i, j, 14, seed), tree };
  }
}
export interface Log {
  x: Metres;
  y: Metres;
  z: Metres;
  turn: Radians;
  species: string;
  log: { r: Metres; L: Metres; ground: Metres[]; id: number };
}
export function* logs(site: Site, stems: Stems, x0: number, y0: number, x1: number, y1: number): Iterable<Log> {
  for (const s of stems.in(x0 - 8, y0 - 8, x1 + 8, y1 + 8)) {
    if (s.bush || (s.id >>> 11) % 9 || s.S.form !== 'crown' && s.S.form !== 'whorl') continue;
    const a = s.yaw * 3, x = s.x + det.cos(a) * s.R * 0.6, y = s.y + det.sin(a) * s.R * 0.6, turn = a + 1, L = 2.5 + ((s.id >>> 9) & 7), z = site.at(x, y).z;
    if (x < x0 || x >= x1 || y < y0 || y >= y1) continue;
    const ground = [-0.5, -0.25, 0, 0.25, 0.5].map(t => Math.round(1000 * (site.at(x + det.cos(turn) * L * t, y + det.sin(turn) * L * t).z - z)) / 1000);
    yield { x, y, z, turn, species: s.S.name, log: { r: Math.round(1000 * s.S.D * (0.22 + 0.4 * ((s.id >>> 5) & 15) / 15)) / 1000, L, ground, id: s.id } };
  }
}
