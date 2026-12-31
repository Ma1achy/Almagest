import { texelM } from '../../../core/math/geometry/cube';
import type { Frame } from '../../../core/physics/frames/coordinates';
import type { Vector3 } from '../../../core/math/vec';
import { groundPart } from '../../../universe/address/place-key';
import type { GroundSamples } from '../matter/gives';
import type { WaterTile } from './tile';

export interface DrawTile {
  readonly address: string;
  readonly body: string;
  readonly page: GroundSamples;
  readonly frame: Frame;
  readonly tile: WaterTile;
}

const addressOf = ({ body, page }: DrawTile) => body + '>' + groundPart(page.tile);

export interface WaterUnderlay {
  readonly covered: ArrayLike<number>;
  set(slot: number, face: number, i: number, j: number, pointsM: readonly Vector3[], coarseM?: readonly Vector3[]): void;
  draw(slot: number, up: number, i: number, j: number, texelM: number): void;
  mesh(slot: number, pointsM: Vector3[]): Vector3[];
}

export function lowerWater(tiles: readonly DrawTile[], underlay: (slots: number) => WaterUnderlay): WaterUnderlay {
  const byLevel = tiles.map((_, i) => i).sort((a, b) => tiles[b]!.page.tile.level - tiles[a]!.page.tile.level);
  const slots = new Map(tiles.map((item, slot) => [addressOf(item), slot]));
  const layers = underlay(tiles.length);
  for (const slot of byLevel) {
    const { body, page, tile } = tiles[slot]!;
    const { face, level, i, j } = page.tile;
    const up = page.above && slots.get(body + '>' + groundPart(page.above));
    layers.set(slot, face, i, j, tile.pointsM, up === undefined ? undefined : tiles[up]!.tile.pointsM);
    layers.draw(slot, up ?? -1, i, j, texelM(page.radiusM, level));
  }
  return layers;
}
