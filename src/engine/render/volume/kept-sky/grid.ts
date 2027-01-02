import { add, dot, scale, sub, type Vector3 } from '../../../../core/math/vec';
import { EDGE_TEXELS, faceAxes, TILE_TEXELS, type SkyTile, type SkyView } from './faces';
import type { KeptTile, KeptTiles } from './tiles';

export const FACE_ROWS = 5, CELL_ROWS = 2, SLOT_ROWS = 1, NO_SLOT = 0xffffffff;

export interface SkyFace {
  readonly face: number;
  readonly left: number;
  readonly top: number;
  readonly wide: number;
  readonly high: number;
  readonly first: number;
}

// source: OURS, a place on a face near the middle of the view in double precision; the chip counts cells from it, so that 32 bits hold in a view however narrow
function anchorOf(view: SkyView, { face, left, top }: SkyFace, level: number): { readonly u: number; readonly v: number; readonly off: Vector3; readonly reach: number; readonly cellX: number; readonly cellY: number } {
  const { right, down, forward } = faceAxes(face), along = dot(view.forward, forward), ahead = along > 0.5;
  const held = (size: number) => ahead ? Math.min(1, Math.max(-1, size / along)) : 0;
  const u = held(dot(view.forward, right)), v = held(dot(view.forward, down)), reach = ahead ? 1 / along : 1, across = 2 ** level;
  const anchor = add(forward, add(scale(right, u), scale(down, v)));
  return { u, v, off: sub(scale(view.forward, reach), anchor), reach, cellX: (u + 1) / 2 * across - left, cellY: (v + 1) / 2 * across - top };
}

function facesOf(tiles: readonly SkyTile[]): readonly SkyFace[] {
  const faces: SkyFace[] = [];
  let first = 0;
  for (let face = 0; face < 6; face++) {
    const on = tiles.filter(tile => tile.face === face);
    if (!on.length) continue;
    const left = Math.min(...on.map(({ x }) => x)), top = Math.min(...on.map(({ y }) => y));
    const wide = Math.max(...on.map(({ x }) => x)) - left + 1, high = Math.max(...on.map(({ y }) => y)) - top + 1;
    faces.push({ face, left, top, wide, high, first });
    first += wide * high;
  }
  return faces;
}

// source: OURS, where a cell of the grid lies in the tile that serves it, in texels from the corner of its slot
function within(cell: SkyTile, { tile, slot }: KeptTile): readonly [number, number, number, number] {
  const cut = 2 ** (cell.level - tile.level), size = TILE_TEXELS / cut;
  return [slot, size, EDGE_TEXELS + (cell.x - tile.x * cut) * size, EDGE_TEXELS + (cell.y - tile.y * cut) * size];
}

export interface SkyGrid { readonly rows: Float32Array; readonly faces: readonly SkyFace[] }

export function skyGrid(tiles: KeptTiles, view: SkyView, seen: readonly SkyTile[], level: number, eye: Vector3, nowS: number, into?: Float32Array): SkyGrid | undefined {
  const faces = facesOf(seen), cells = faces.reduce((sum, { wide, high }) => sum + wide * high, 0), cellsAt = 1 + FACE_ROWS * faces.length, slotsAt = cellsAt + CELL_ROWS * cells;
  const size = 4 * (slotsAt + SLOT_ROWS * tiles.slots);
  if (into && size > into.length) return undefined;
  const rows = into?.subarray(0, size) ?? new Float32Array(size), words = new Uint32Array(rows.buffer, rows.byteOffset, size);
  words.set([faces.length, cellsAt, slotsAt, tiles.whole ? 1 : 0]);
  faces.forEach((on, i) => {
    const { face, wide, high, first } = on, { right, down, forward } = faceAxes(face), { u, v, off, reach, cellX, cellY } = anchorOf(view, on, level), at = 4 * (1 + FACE_ROWS * i);
    const local = (of: Vector3, size: number) => [size * dot(of, right), size * dot(of, down), size * dot(of, forward)];
    const cellsAPixel = 2 ** level / 2 / view.focalPx;
    rows.set([...local(view.right, reach), reach], at);
    rows.set([...local(view.down, reach), cellsAPixel], at + 4);
    rows.set([...local(off, 2 ** level / 2), 2 / 2 ** level], at + 8);
    rows.set([u, v, cellX, cellY], at + 12);
    words.set([wide, high, first, face], at + 16);
    for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
      const cell = { shell: seen[0]!.shell, level, face, x: on.left + x, y: on.top + y }, kept = tiles.finest(cell), to = 4 * (cellsAt + CELL_ROWS * (first + y * wide + x));
      if (!kept) { words[to] = words[to + 4] = NO_SLOT; continue; }
      const under = tiles.under(kept);
      rows.set(within(cell, kept), to);
      words[to] = kept.slot;
      rows.set(under ? within(cell, under) : [0, 0, 0, 0], to + 4);
      words[to + 4] = under?.slot ?? NO_SLOT;
    }
  });
  for (const kept of tiles.all) rows.set([...sub(kept.eye, eye), tiles.shown(kept, nowS)], 4 * (slotsAt + SLOT_ROWS * kept.slot));
  return { rows, faces };
}
