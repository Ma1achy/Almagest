import { CELLS, direction, nodeAt, texelM } from '../../../../core/math/geometry/cube';
import { log2, two } from '../../../../core/math/det';
import { add, cross, dot, scale, sub, unit, type Vector3 } from '../../../../core/math/vec';
import type { TileAt } from '../../../../universe/address/place-key';

// source: OURS, half the side of the square of ground that a shore is solved over, and its nodes: three metres apart, eight to the shortest breaker that is told
export const SHORE_HALF_M = 200, SHORE_NODES = 128;
const CELL_M = 260, HEADINGS = 16, REGION = 6;

export const shoreLevel = (radiusM: number) => Math.max(REGION, Math.ceil(log2(texelM(radiusM, 0) * CELLS / CELL_M)));
export const shoreTile = ({ face, level, i, j }: TileAt, radiusM: number): TileAt | undefined => {
  const own = shoreLevel(radiusM), up = two(level - own);
  return level < own ? undefined : { face, level: own, i: Math.floor(i / up), j: Math.floor(j / up) };
};

const middleOf = ({ face, level, i, j }: TileAt): Vector3 => direction(face, nodeAt(level, (i + 0.5) * CELLS), nodeAt(level, (j + 0.5) * CELLS));

// source: OURS, the sea that comes to a shore is read some way off it, on whichever side has the highest
const OFF_M = 2500;
export function shoreProbes(tile: TileAt, radiusM: number): Vector3[] {
  const middle = middleOf(tile), east = unit(cross(Math.abs(middle[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], middle)), north = cross(middle, east);
  return [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([x, y]) => unit(add(middle, add(scale(east, x! * OFF_M / radiusM), scale(north, y! * OFF_M / radiusM)))));
}

export interface ShoreFrame { readonly middle: Vector3; readonly out: Vector3; readonly along: Vector3; readonly atM: readonly [number, number] }

export function shoreFrame(tile: TileAt, radiusM: number, heightAt: (way: Vector3) => number): ShoreFrame {
  const middle = middleOf(tile), wide = two(REGION);
  const region = middleOf({ face: tile.face, level: tile.level - REGION, i: Math.floor(tile.i / wide), j: Math.floor(tile.j / wide) });
  const first = unit(cross(Math.abs(region[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], region)), second = cross(region, first);
  let east = 0, north = 0;
  const steps = 9;
  for (let y = 0; y < steps; y++) for (let x = 0; x < steps; x++) {
    const a = 2 * x / (steps - 1) - 1, b = 2 * y / (steps - 1) - 1, reach = SHORE_HALF_M / radiusM;
    const h = Math.min(6, Math.max(-12, heightAt(unit(add(middle, add(scale(first, a * reach), scale(second, b * reach)))))));
    east -= a * h;
    north -= b * h;
  }
  // source: OURS, squares beside each other look the same way out unless the shore turns, so that their waves go on from one to the next
  const turn = 2 * Math.PI / HEADINGS * Math.round(Math.atan2(north, east) / (2 * Math.PI) * HEADINGS);
  const flat = unit(add(scale(first, Math.cos(turn)), scale(second, Math.sin(turn))));
  const out = unit(sub(flat, scale(middle, dot(flat, middle)))), along = cross(middle, out);
  const away = scale(sub(middle, region), radiusM);
  return { middle, out, along, atM: [dot(away, flat), dot(away, cross(region, flat))] };
}

// source: OURS, a sea comes to all squares of a region from one line far out, past the corners of the region, and its bed is read at the same places for every square of a row, so that their waves keep one time
const FROM_M = 14000, LINE_STEP_M = 40;
export interface ShoreLine { readonly ways: readonly Vector3[]; readonly fromM: number; readonly stepM: number; readonly lastM: number }
export function shoreLine({ middle, out, along, atM }: ShoreFrame, radiusM: number): ShoreLine {
  const texelM = 2 * SHORE_HALF_M / SHORE_NODES, edgeM = SHORE_HALF_M - texelM / 2, steps = Math.floor((FROM_M - atM[0] - edgeM) / LINE_STEP_M), away = (toM: number) => scale(out, toM / radiusM), aside = scale(along, texelM / 2 / radiusM);
  const at = (n: number) => FROM_M - n * LINE_STEP_M - atM[0];
  return { ways: Array.from({ length: steps + 1 }, (_, n) => unit(add(middle, add(away(at(n)), aside)))), fromM: FROM_M, stepM: LINE_STEP_M, lastM: at(steps) - edgeM };
}

export function* shoreNodes({ middle, out, along }: ShoreFrame, radiusM: number, nodes = SHORE_NODES): Generator<Vector3> {
  for (let y = 0; y < nodes; y++) for (let x = 0; x < nodes; x++) {
    const at = (n: number) => ((n + 0.5) / nodes * 2 - 1) * SHORE_HALF_M / radiusM;
    yield unit(add(middle, add(scale(out, at(x)), scale(along, at(y)))));
  }
}
