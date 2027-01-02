import type { FlatRows } from '../debug-picture/rows';
import type { RunPlaces } from '../debug-picture/rows/places';
import type { FlatScene } from '../debug-picture/scene';
import { nameWater, type PackedWater } from './pack';

export interface WaterLaying { readonly key: string; readonly frame: number; readonly water: PackedWater }
interface Stands { readonly water: PackedWater; readonly frame: number; readonly corner: number; readonly wave: number; readonly corners: number; readonly waves: number }

const TRIANGLE = 3;
const layings = new WeakMap<FlatScene, ReadonlyMap<string, Stands>>();

// source: OURS, a place that no tile has now keeps triangles without a width, which draw nothing and name a body that is there
function fillGaps(rows: FlatRows, runs: ReturnType<RunPlaces['lay']>, each: number, filled: (key: string) => number) {
  const { stride } = rows;
  let last: number | undefined, end = 0;
  for (const [key, { first, room }] of [...runs].sort(([, a], [, b]) => a.first - b.first)) {
    const from = first * each, like = last ?? from * stride;
    if (end < from) rows.repeat(like, end, from);
    last = from * stride;
    rows.repeat(last, from + filled(key), from + room * each);
    end = from + room * each;
  }
}

// source: OURS, a tile keeps its place among the rows while others come and go, and one that stands as it stood is not looked at again
export function layWater(out: FlatScene, tiles: readonly WaterLaying[]) {
  const runs = out.waterRuns.lay(new Map(tiles.map(({ key, water }) => [key, water.order.length / TRIANGLE])));
  const waveRuns = out.waveRuns.lay(new Map(tiles.map(({ key, water }) => [key, water.waves.rows.length / out.waves.stride])));
  const before = layings.get(out), now = new Map<string, Stands>();
  for (const { key, frame, water } of tiles) {
    const { first, room } = runs.get(key)!, waves = waveRuns.get(key)!, corner = TRIANGLE * first, wave = waves.first, stood = before?.get(key);
    const stands = { water, frame, corner, wave, corners: TRIANGLE * room, waves: waves.room };
    now.set(key, stands);
    if (stood && stood.water === water && stood.frame === frame && stood.corner === corner && stood.wave === wave && stood.corners === stands.corners && stood.waves === stands.waves) continue;
    nameWater(water, frame, wave);
    out.water.lay(water.words, water.order, corner);
    out.waves.lay(new Uint32Array(water.waves.rows.buffer), undefined, wave);
  }
  for (const { corner, wave, corners, waves } of now.values()) { out.water.upTo(corner + corners); out.waves.upTo(wave + waves); }
  fillGaps(out.water, runs, TRIANGLE, key => now.get(key)!.water.order.length);
  layings.set(out, now);
}
