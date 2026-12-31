import { add, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { clamp, smooth } from '../../terrain/noise';
import type { Moment } from '../../../../universe/time/clock';
import { later, shoreBeat, SHORE_SEED } from './beat';
import { SHORE_HALF_M, SHORE_NODES } from './frame';
import { shoreLate, shoreSize } from './noise.twin';
import { SHORE_ROWS, type ShoreMap } from './solve';

export interface Burst { readonly named: string; readonly direction: Vector3; readonly away: Vector3; readonly begins: Moment; readonly lastsS: number; readonly speedMS: number; readonly waterM3: number; readonly wideM: number }

// source: coast/map.rs at, the places of what a node tells
const TIME = 0, SHARE = 1, HIGH = 6, PAST = 10, WALL = 17, WALL_X = 18, WALL_Y = 19, THROWN = 20, BED = 29;
// source: OURS, bursts stand this far apart along a wall, each as wide
const APART_M = 9, NEAR_WALL_M = 4.5;
// source: ESTIMATE, a wave that has not broken climbs a wall by about its own height, and one that breaks on it throws its water several times as high; Peregrine 2003, Water-wave impact on walls, tells of jets far faster than the wave itself
const CLIMBS = 1.2, THROWS = 5;
// source: ESTIMATE, the share of the square of a wave's height that leaves the water, a cubic metre a metre of wall for a wave of some six metres
const THROWN_SHARE = 0.03;

interface Wall { readonly at: readonly [number, number]; readonly rows: Float32Array }
const walls = new WeakMap<ShoreMap, readonly Wall[]>();

function wallsOf(map: ShoreMap): readonly Wall[] {
  const found: Wall[] = [], floats = 4 * SHORE_ROWS;
  for (let i = 0; i < SHORE_NODES * SHORE_NODES; i++) {
    const rows = map.rows.subarray(floats * i, floats * (i + 1));
    if (!(rows[THROWN]! > 0.2 && rows[WALL]! < NEAR_WALL_M && rows[BED]! < -0.3 && rows[SHARE]! > 0.2)) continue;
    const place = (n: number) => ((n + 0.5) / SHORE_NODES * 2 - 1) * SHORE_HALF_M, at = [place(i % SHORE_NODES), place(Math.floor(i / SHORE_NODES))] as const;
    if (Math.max(Math.abs(at[0]), Math.abs(at[1])) > 0.9 * SHORE_HALF_M || found.some(wall => Math.hypot(wall.at[0] - at[0], wall.at[1] - at[1]) < APART_M)) continue;
    found.push({ at, rows });
  }
  return found;
}

export function burstsOf(map: ShoreMap, gravityMS2: number, now: Moment, beforeS: number, afterS: number): Burst[] {
  const all = walls.get(map) ?? wallsOf(map), { frame, radiusM, periodS, way } = map, beat = shoreBeat(map, now), bursts: Burst[] = [];
  walls.set(map, all);
  all.forEach(({ at: [x, y], rows }, k) => {
    const crestM = way[0] * (y + frame.atM[1]) - way[1] * (x + frame.atM[0]), here = beat.share - rows[TIME]! / periodS;
    const first = beat.wave + Math.floor(here - beforeS / periodS) - 1, last = beat.wave + Math.ceil(here + afterS / periodS) + 1;
    for (let n = first; n <= last; n++) {
      const inS = (n - beat.wave + shoreLate(SHORE_SEED, n, crestM) - here) * periodS;
      if (inS < -beforeS || inS > afterS) continue;
      const size = shoreSize(SHORE_SEED, n, crestM), i = Number(size > 0.8) + Number(size > 1.25), sizes = [0.35, 0.8, 1.25, 1.8];
      const pick = (from: number) => { const f = clamp((size - sizes[i]!) / (sizes[i + 1]! - sizes[i]!), -0.6, 1.2); return rows[from + i]! + (rows[from + i + 1]! - rows[from + i]!) * f; };
      const highM = pick(HIGH), pastS = pick(PAST);
      if (!(highM > 0.25)) continue;
      const onIt = smooth(-2.5, -0.3, pastS) * smooth(3, 0.8, pastS), climbs = CLIMBS + (THROWS - CLIMBS) * onIt;
      const direction = unit(add(frame.middle, add(scale(frame.out, x / radiusM), scale(frame.along, y / radiusM))));
      bursts.push({ named: [k, n].join(' '), direction, away: unit(add(scale(frame.out, rows[WALL_X]!), scale(frame.along, rows[WALL_Y]!))), begins: later(now, inS), lastsS: 0.15 + 0.12 * highM,
        speedMS: Math.sqrt(2 * gravityMS2 * climbs * highM), waterM3: THROWN_SHARE * (0.2 + 0.8 * onIt) * highM * highM * APART_M, wideM: APART_M });
    }
  });
  return bursts;
}
