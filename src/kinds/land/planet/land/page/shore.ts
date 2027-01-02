import { CELLS, faceOf } from '../../../../../core/math/geometry/cube';
import { hypot, two } from '../../../../../core/math/det';
import type { Vector3 } from '../../../../../core/math/vec';
import { sheet, groundHeight, type Land, type World } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { figureRiseM } from '../../../../../makers/land/planet-sites/land/ground/datum-radius';
import { smooth } from '../../../../../makers/land/terrain/noise';
import { shoreFrame, shoreLevel, shoreLine, shoreNodes, SHORE_HALF_M, SHORE_NODES } from '../../../../../makers/land/waters/shore/frame';
import type { ShoreSea } from '../../../../../makers/land/waters/shore/sea';
import { solveShore, type ShoreMap } from '../../../../../makers/land/waters/shore/solve';
import type { TileAt } from '../../../../../universe/address/place-key';
import { worldFor } from '../../../../../engine/run/fields/near';

export interface ShoreJob { readonly land: Land; readonly radiusM: number; readonly tile: TileAt; readonly levelM: number; readonly sea: ShoreSea }

function groundAt(w: World, level: number, ways: readonly Vector3[]): Float32Array {
  const n = CELLS / 2 * two(level), out = new Float32Array(ways.length), places = ways.map(way => { const { face, u, v } = faceOf(way); return { face, x: (u + 1) * n, y: (v + 1) * n }; });
  for (const face of new Set(places.map(p => p.face))) {
    const own = places.filter(p => p.face === face), low = (side: 'x' | 'y') => Math.floor(own.reduce((least, p) => Math.min(least, p[side]), Infinity));
    const x0 = low('x'), y0 = low('y'), nx = 2 + Math.ceil(own.reduce((most, p) => Math.max(most, p.x), 0)) - x0, ny = 2 + Math.ceil(own.reduce((most, p) => Math.max(most, p.y), 0)) - y0;
    const { h } = sheet(w, face, level, x0, y0, nx, ny, true);
    places.forEach((p, i) => {
      if (p.face !== face) return;
      const a = Math.floor(p.x) - x0, b = Math.floor(p.y) - y0, f = p.x - x0 - a, g = p.y - y0 - b, o = b * nx + a;
      out[i] = (h[o]! * (1 - f) + h[o + 1]! * f) * (1 - g) + (h[o + nx]! * (1 - f) + h[o + nx + 1]! * f) * g;
    });
  }
  return out;
}

export function shoreOf({ land, radiusM, tile, levelM, sea }: ShoreJob): ShoreMap {
  // source: OURS, levelM stands over the world's own figure, whose rise over the ball of the mean radius each place takes off its ground
  const riseM = (way: Vector3) => figureRiseM(land.datum, radiusM, way);
  const w = worldFor(land, radiusM), broad = groundHeight(w, shoreLevel(radiusM) - 2);
  const frame = shoreFrame(tile, radiusM, way => broad(way) - riseM(way) - levelM);
  // source: OURS, a tile of a shore has 64 texels a side, some three to four metres each, as its nodes are
  const nodes = [...shoreNodes(frame, radiusM)], bedM = groundAt(w, shoreLevel(radiusM), nodes).map((h, i) => h - riseM(nodes[i]!) - levelM);
  const stepM = 2 * SHORE_HALF_M / SHORE_NODES, at = (x: number, y: number) => bedM[Math.min(SHORE_NODES - 1, Math.max(0, y)) * SHORE_NODES + Math.min(SHORE_NODES - 1, Math.max(0, x))]!;
  // source: ESTIMATE, sand lies no steeper than some 32 degrees, so ground steeper than that is rock
  const hard = bedM.map((_, i) => {
    const x = i % SHORE_NODES, y = Math.floor(i / SHORE_NODES);
    return smooth(0.45, 0.75, hypot(at(x + 1, y) - at(x - 1, y), at(x, y + 1) - at(x, y - 1)) / (2 * stepM));
  });
  const line = shoreLine(frame, radiusM), map = solveShore(frame, radiusM, sea, bedM, hard, line, Float32Array.from(line.ways, way => broad(way) - riseM(way) - levelM), levelM, land.gravity);
  return land.datum ? { ...map, figureRiseM: riseM(frame.middle) } : map;
}
