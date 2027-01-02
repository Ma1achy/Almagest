import { packNormal } from '../../../core/math/geometry/normal';
import { faceOf, finestLevel, texelM } from '../../../core/math/geometry/cube';
import { len, unit, type Vector3 } from '../../../core/math/vec';
import { worldFor } from '../../../engine/run/fields/near';
import type { Cell } from '../../../engine/run/things/kind';
import { around } from '../../../engine/simulate/light/around';
import { gap } from '../../../engine/simulate/solid/geometry/shapes';
import type { Item, Made } from '../../../makers/shared/records/things';
import { net } from '../../../makers/land/local-ground/isles/net';
import { passageFrame } from '../../../makers/land/planet-sites/land/ground/bore';
import { heightsOf, type Land } from '../../../makers/land/planet-sites/land/ground/relief';
import { boreOf, type Passage } from '../../../makers/land/terrain/landforms/water/channels/passage';
import { STONES } from '../../../makers/land/terrain/history/stone';
import { blend } from '../../../makers/land/terrain/patterns/light';

export interface PassageTile {
  passage: Passage;
  land: Land;
  radiusM: number;
  reachM: number;
  cellM: number;
}

export function* roofs(land: Land, radiusM: number, cell: Cell): Iterable<Item<PassageTile>> {
  if (!land.passages) return;
  const count = 2 ** cell.level;
  const index = (x: number) => Math.min(count - 1, Math.floor((1 + x) * count / 2));
  for (const passage of land.passages) {
    const finestM = texelM(radiusM, finestLevel(radiusM));
    if (passage.radiusM < 2 * finestM) continue;
    const { mid, halfM } = passageFrame(passage);
    const { face, u, v } = faceOf(mid);
    if (face !== cell.at[0] || index(u) !== cell.at[1] || index(v) !== cell.at[2]) continue;
    const reachM = halfM + 4 * passage.radiusM;
    yield { n: passage.seed, place: { frame: cell.frame, offset: mid, turn: [0, 0, 0, 1] },
      data: { passage, land: { ...land, passages: undefined }, radiusM, reachM, cellM: Math.max(passage.radiusM / 16, finestM) } };
  }
}

export function passageMesh(tile: PassageTile, step: number, groundM = heightsOf(worldFor(tile.land, tile.radiusM), tile.radiusM)): Made {
  const { passage, radiusM } = tile;
  const { halfM, offset, vector } = passageFrame(passage);
  const r = passage.radiusM, cell = step * tile.cellM;
  const bore = boreOf(passage);
  const edge = 2 * r, end = halfM + edge;
  const width = Math.ceil(2 * end / cell) + 5, rows = Math.ceil(2 * edge / cell) + 5;
  const heights = new Float64Array(width * rows);
  let top = edge;
  for (let j = 0; j < rows; j++) for (let i = 0; i < width; i++) {
    const point = offset(i * cell - end, j * cell - edge, 0);
    const h = radiusM + groundM(unit(point), cell) - len(point);
    heights[j * width + i] = h;
    top = Math.max(top, h);
  }
  const solid = (x: number, y: number, z: number) => {
    const i = Math.round((x + end) / cell), j = Math.round((y + edge) / cell);
    if (i < 0 || j < 0 || i >= width || j >= rows) return -Infinity;
    return Math.min(heights[j * width + i]! - z, gap(bore, offset(x, y, z)));
  };
  const stretch = Math.max(1, (top - edge) / edge);
  const high = (z: number) => z <= edge ? z : edge + (z - edge) * stretch;
  const sky = around((x, y, z) => -solid(x, y, z), cell, end, true);
  const mesh = net((x, y, z) => solid(x, y, high(z)), {
    lo: [-end, -edge, -edge], hi: [end, edge, 2 * edge + cell], cell, mat: 0, rough: top + edge,
  });
  const words = new Uint32Array(mesh.nv * 5), floats = new Float32Array(words.buffer);
  const pigment = blend(STONES[passage.lining].of);
  const colour = pigment.reduce((bits, c, i) => bits | Math.round(255 * Math.sqrt(c)) << (8 * i), 0);
  for (let i = 0; i < mesh.nv; i++) {
    const [x, y, z] = mesh.at(i);
    const local = unit([mesh.q.a[3 * i]!, mesh.q.a[3 * i + 1]!, mesh.q.a[3 * i + 2]! / (z > edge ? stretch : 1)]);
    const normal = vector(...local);
    const position: Vector3 = vector(x, y, high(z));
    floats.set(position, i * 5);
    words[5 * i + 3] = packNormal(normal);
    words[5 * i + 4] = colour | Math.round(255 * sky([x, y, high(z)], local)) << 24;
  }
  return { index: Uint32Array.from(mesh.f.get()), words };
}
