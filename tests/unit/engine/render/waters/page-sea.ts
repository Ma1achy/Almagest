import { CELLS, direction, nodeAt } from '../../../../../src/core/math/geometry/cube';
import { add, cross, dot, len, scale, sub, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { succeeded } from '../../../../../src/core/result';
import { waterRows, type FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { Waters } from '../../../../../src/makers/land/waters/gives';
import { tileWaves, type CornerWaves } from '../../../../../src/engine/render/waters/record';
import { layWater } from '../../../../../src/engine/render/waters/lay';
import { grainsFallM, packWater } from '../../../../../src/engine/render/waters/pack';
import { openSidesOf } from '../../../../../src/engine/render/waters/hems';
import { Shores } from '../../../../../src/engine/render/waters/shores';
import { FALL_KEY, wavesKey } from '../../../../../src/engine/render/waters/part';
import { seaCorner, waterTile, type Bed } from '../../../../../src/engine/render/waters/tile';
import { washed } from '../../../../../src/engine/render/waters/wash';
import { TEXEL_PX } from '../../../../../src/engine/run/level/texels';
import { choose, type Heights } from '../../../../../src/kinds/land/planet/land/ground/choose';
import { patchOf, type GroundView } from '../../../../../src/kinds/land/planet/land/ground/ask';
import { PageTable } from '../../../../../src/kinds/land/planet/land/page/table';
import { octaveTiles } from '../../../../../src/makers/land/sea/octaves';
import { shoreFrame, shoreLine, shoreNodes, SHORE_NODES } from '../../../../../src/makers/land/waters/shore/frame';
import { solveShore, type ShoreMap } from '../../../../../src/makers/land/waters/shore/solve';
import type { WaterLight } from '../../../../../src/makers/land/waters/light/incident';
import type { TileAt } from '../../../../../src/universe/address/place-key';
import type { Moment } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';
import { seaWorld } from './sea';

export const radiusM = 6.371e6, gravityMS2 = 9.8;
// source: world.ts, a wash is seen from no farther, and waves feel a shore some four of their heights deep
const WASH_M = 400, SURF_DEPTHS = 4, SHORE_CELL_M = 200;
const DEEP_M = 60, TOP_M = 40;
const LIGHT: WaterLight = { wavelengthsUm: [0.61, 0.55, 0.465], incidentDirectNmgy: [1, 1, 1], throughDirectNmgy: [1, 1, 1], skyNmgy: [1, 1, 1], angularRadiusRad: 0.00465, sun: [0, 0, 1], beamNmgy: [1, 1, 1] };

export interface Coast { readonly slope: number; readonly heightM: number; readonly periodS: number; readonly windMS: number; readonly tile: TileAt }
// source: OURS, the mean sea of a place and the light on it are read once for a coast and not at each moment, for only its waves move here
const READ_AT: Moment = 0n, KEPT = 1500;
const tilesOf = new Map<string, Map<string, { readonly page: Bed; readonly tile: ReturnType<typeof waterTile> }>>();
export type Corners = readonly [Vector3, Vector3, Vector3];

// source: OURS, a beach that sinks by its slope away from the land, still line 100 m landward of the middle of its square
export function coastOf({ slope, heightM, periodS, windMS, tile }: Coast) {
  const { middle, out, along } = shoreFrame(tile, radiusM, () => 0), east = unit([-middle[1], middle[0], 0]), north = cross(middle, east);
  const bedM = (way: Vector3) => Math.min(TOP_M, Math.max(-DEEP_M, -slope * (radiusM * dot(way, out) + 100)));
  const toLand = Math.atan2(-dot(out, north), -dot(out, east)), squares = new Map<string, ShoreMap>(), sea = [slope, windMS, tile.face, tile.level, tile.i, tile.j].join('/'), tiles = tilesOf.get(sea) ?? new Map<string, { readonly page: Bed; readonly tile: ReturnType<typeof waterTile> }>();
  for (const other of tilesOf.keys()) if (other !== sea) tilesOf.delete(other);
  tilesOf.set(sea, tiles);
  const world = seaWorld(windMS, { bedHeightM: bedM });
  const shoreAt = (own: TileAt) => {
    const key = [own.face, own.level, own.i, own.j].join('/'), had = squares.get(key);
    if (had) return had;
    const frame = shoreFrame(own, radiusM, bedM), bed = Float32Array.from([...shoreNodes(frame, radiusM)], bedM), line = shoreLine(frame, radiusM);
    const made = solveShore(frame, radiusM, { heightM, periodS, directionRad: toLand, windMS: 0, windRad: 0 }, bed, new Float32Array(SHORE_NODES * SHORE_NODES), line, Float32Array.from(line.ways, bedM), 0, gravityMS2);
    squares.set(key, made);
    return made;
  };
  return { middle, out, along, bedM, shoreAt, tiles, world };
}

// source: world.ts drawPicture, the same tiles of the same levels through the same functions; its waters are those of the coast and its light is even
export async function layPageSea(coast: ReturnType<typeof coastOf>, view: GroundView, flat: FlatScene, body: number, now: Moment): Promise<Corners[]> {
  const { bedM, world, tiles } = coast, eyeM = scale(view.eye, 1e3), table = new PageTable(4096), low = new Float32Array(4096).fill(-DEEP_M / 1e3), high = new Float32Array(4096).fill(TOP_M / 1e3);
  for (let face = 0; face < 6; face++) table.take({ ball: 0, face, level: 0, i: 0, j: 0 }, 0);
  const wayOf = ({ face, level, i, j }: TileAt) => direction(face, nodeAt(level, (i + 0.5) * CELLS), nodeAt(level, (j + 0.5) * CELLS)), nameOf = ({ face, level, i, j }: TileAt) => [face, level, i, j].join('/');
  const heights: Heights = { low, high, waterKm: 0, guessKm: (_, below) => bedM(wayOf(below)) / 1e3 };
  const names = choose(table, heights, 0, radiusM / 1e3, [view], TEXEL_PX, Infinity).map(({ name }) => name), parted = new Set(names.map(({ face, level, i, j }) => nameOf({ face, level: level - 1, i: i >> 1, j: j >> 1 })));
  const waters: Waters = { at: ({ direction: dir, cellM }) => world.at({ dir, footprintM: cellM }, READ_AT) as never, shoreAt: async own => succeeded(coast.shoreAt(own)) }, lightAt = () => succeeded(LIGHT);
  const shores = new Shores(() => {}), selected = names.filter(name => !parted.has(nameOf(name))).flatMap(name => {
    const key = nameOf(name), had = tiles.get(key), { face, level, i, j } = name, page: Bed = had?.page ?? { tile: { face, level, i, j }, above: undefined, radiusM } as never;
    const made = had?.tile ?? waterTile(page, waters, lightAt);
    if (!had && tiles.size < KEPT) tiles.set(key, { page, tile: made });
    const { mid, reach } = patchOf(radiusM, face, level, i, j);
    return [{ page, tile: valueOf(made), besideM: len(sub(scale(mid, radiusM), eyeM)) - reach }];
  });
  shores.begin();
  for (const { page, tile, besideM } of selected)
    if (tile.corners.some(({ clearanceM, reading }) => Math.abs(clearanceM) < Math.max(SURF_DEPTHS * reading.wave.significantHeightM, SURF_DEPTHS / 2))) shores.want(body, 'beach', page.tile, radiusM, Math.max(besideM, 0), waters);
  await new Promise(done => { setTimeout(done, 5); });
  const drawn = new Set(selected.map(({ page }) => nameOf(page.tile))), triangles: Corners[] = [], laid: Parameters<typeof layWater>[1][number][] = [];
  let octaves = 0;
  for (const { page, tile: still, besideM } of selected) {
    const shore = besideM < WASH_M ? shores.standing('beach', page.tile, radiusM, map => seaCorner(map.seaward, SHORE_CELL_M, waters, lightAt)) : undefined;
    const tile = shore ? washed(still, shore.map, shore.sea) : still, corners: CornerWaves[] = tileWaves(page, tile);
    if (!corners.length) continue;
    for (const corner of corners) octaves |= corner.octaves;
    laid.push({ key: nameOf(page.tile), frame: body, water: packWater(tile, corners, openSidesOf(page.tile, name => drawn.has(nameOf(name)))) });
  }
  for (const fault of shores.faults) throw new Error(fault);
  layWater(flat, laid);
  // source: lay.ts, a mark names the row of its triangle, and rows that no tile has now stand between those of others
  const { floats, stride, count } = flat.water, pointOf = (row: number) => [0, 1, 2].map(k => floats[row * stride + k]! + floats[row * stride + waterRows.float('low') + k]!) as unknown as Vector3;
  for (let row = 0; row < count; row += 3) triangles.push([pointOf(row), pointOf(row + 1), pointOf(row + 2)]);
  const fallM = grainsFallM(now);
  flat.volumes.hold({ key: FALL_KEY, revision: fallM, data: Float32Array.of(fallM, 0, 0, 0) });
  flat.volumes.hold({ key: wavesKey(body), revision: 1, data: octaveTiles({ gravityMS2, tensionM3S2: 7.3e-5 }, octaves, now).rows });
  shores.lay(flat, now, gravityMS2, new Float32Array(4));
  return triangles;
}

export interface Mark { readonly awayM: number; readonly u: number; readonly v: number; readonly triangle: number }
export interface Lens { readonly eye: Vector3; readonly right: Vector3; readonly down: Vector3; readonly forward: Vector3; readonly width: number; readonly height: number; readonly pxAcross: number; readonly pxDown: number; readonly offPx: number }

// source: pass.wgsl crossingHit, the nearest triangle of a pixel once each is brought onto the ball by arc.wgsl
export function markWater(triangles: readonly Corners[], { eye, right, down, forward, width, height, pxAcross, pxDown, offPx }: Lens): (Mark | undefined)[] {
  const marks: (Mark | undefined)[] = new Array(width * height).fill(undefined), camera = (p: Vector3): Vector3 => { const to = sub(p, eye); return [dot(to, right), dot(to, down), dot(to, forward)]; }, middle = camera([0, 0, 0]);
  triangles.forEach((corners, triangle) => {
    const at = corners.map(camera) as [Vector3, Vector3, Vector3], [a, b, c] = at, near = at.flatMap((p, i) => {
      const q = at[(i + 1) % 3]!, kept = p[2] > 1e-3 ? [p] : [];
      return p[2] > 1e-3 === q[2] > 1e-3 ? kept : [...kept, add(p, scale(sub(q, p), (1e-3 - p[2]) / (q[2] - p[2])))];
    });
    if (near.length < 3) return;
    const xs = near.map(p => p[0] / p[2] * pxAcross + offPx + width / 2 - 0.5), ys = near.map(p => p[1] / p[2] * pxDown + height / 2 - 0.5);
    const e1 = sub(b, a), e2 = sub(c, a), face = cross(e1, e2), over = dot(a, face), q = cross(scale(a, -1), e1), sides = [dot(e1, e1), dot(sub(b, c), sub(b, c)), dot(e2, e2)];
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(height - 1, Math.ceil(Math.max(...ys))); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(width - 1, Math.ceil(Math.max(...xs))); x++) {
      const ray = unit([(x + 0.5 - width / 2 - offPx) / pxAcross, (y + 0.5 - height / 2) / pxDown, 1]), sinks = dot(ray, face), flatM = over / sinks;
      if (!(flatM > 0)) continue;
      const p = cross(ray, e2), size = dot(e1, p), u = -dot(a, p) / size, v = dot(ray, q) / size;
      if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue;
      const w = 1 - u - v, underM2 = w * u * sides[0]! + u * v * sides[1]! + v * w * sides[2]!, climb = dot(ray, sub(scale(ray, flatM), middle)), furtherM = (climb < 0 ? -1 : 1) * underM2 / (Math.abs(climb) + Math.sqrt(climb * climb + underM2));
      const awayM = furtherM > -flatM && underM2 > 0 ? flatM + furtherM : flatM, i = y * width + x;
      if (!(marks[i] && marks[i].awayM <= awayM)) marks[i] = { awayM, u, v, triangle };
    }
  });
  return marks;
}
