import { groundPart, type TileAt } from '../../../../../universe/address/place-key';
import type { Moment } from '../../../../../universe/time/clock';
import { axisOf, CELLS, DEEPEST, direction, nodeAt, STORE } from '../../../../../core/math/geometry/cube';
import { two } from '../../../../../core/math/det';
import type { Vector3 } from '../../../../../core/math/vec';

export interface GroundEditTile {
  readonly address: { readonly ground: TileAt };
  readonly side: number;
  readonly scaleM: number;
  readonly deltas: Int32Array;
  readonly since?: string;
}

export interface GroundEditSource {
  tile(face: number, level: number, i: number, j: number): GroundEditTile | undefined;
}

export type Edits = readonly GroundEditTile[];

export function editM(tile: GroundEditTile, d: Vector3): number {
  const { face, level, i, j } = tile.address.ground;
  const axis = axisOf(face), front = d[axis]! * (face & 1 ? -1 : 1);
  if (front <= 0) return 0;
  const { side, deltas, scaleM } = tile;
  const padding = side === STORE ? 1 : 0;
  const width = side === STORE ? CELLS : side - 1;
  const at = (component: number, index: number) =>
    padding + width * ((d[component]! / front + 1) * two(level) / 2 - index);
  const x = at((axis + 1) % 3, i), y = at((axis + 2) % 3, j);
  if (x <= -1 || y <= -1 || x >= side || y >= side) return 0;
  const a = Math.floor(x), b = Math.floor(y);
  const delta = (u: number, v: number) =>
    u < 0 || v < 0 || u >= side || v >= side ? 0 : deltas[v * side + u]!;
  const row = (v: number) => delta(a, v) * (1 - (x - a)) + delta(a + 1, v) * (x - a);
  return scaleM * (row(b) * (1 - (y - b)) + row(b + 1) * (y - b));
}

export function savedHeightM(changes: GroundEditSource, moment: Moment) {
  const last = Array.from({ length: 6 * (DEEPEST + 1) }, () => ({ x: NaN, y: NaN, tiles: [] as GroundEditTile[] }));
  return (d: Vector3, found?: Map<string, GroundEditTile>) => {
    let totalM = 0;
    for (let face = 0; face < 6; face++) {
      const axis = axisOf(face), front = d[axis]! * (face & 1 ? -1 : 1);
      if (front <= 0) continue;
      const u = (d[(axis + 1) % 3]! / front + 1) / 2;
      const v = (d[(axis + 2) % 3]! / front + 1) / 2;
      for (let level = 0; level <= DEEPEST; level++) {
        const count = two(level), x = Math.floor(u * count), y = Math.floor(v * count);
        if (x < -1 || x > count || y < -1 || y > count) break;
        const near = last[6 * level + face]!;
        if (x !== near.x || y !== near.y) {
          near.x = x;
          near.y = y;
          near.tiles.length = 0;
          for (let j = Math.max(0, y - 1); j <= Math.min(count - 1, y + 1); j++) {
            for (let i = Math.max(0, x - 1); i <= Math.min(count - 1, x + 1); i++) {
              const tile = changes.tile(face, level, i, j);
              if (tile && (tile.since === undefined || BigInt(tile.since) <= moment)) near.tiles.push(tile);
            }
          }
        }
        for (const tile of near.tiles) {
          if (found) found.set(groundPart(tile.address.ground), tile);
          else totalM += editM(tile, d);
        }
      }
    }
    return totalM;
  };
}

export function pageEdits({ face, level, i, j }: TileAt, read: ReturnType<typeof savedHeightM>): Edits {
  const found = new Map<string, GroundEditTile>();
  for (let y = -2; y < STORE; y++) for (let x = -2; x < STORE; x++) {
    read(direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y)), found);
  }
  return [...found.values()].sort((a, b) => {
    const x = a.address.ground, y = b.address.ground;
    return x.face - y.face || x.level - y.level || x.j - y.j || x.i - y.i;
  });
}
