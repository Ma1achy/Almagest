import { dearly } from '../../../../core/tape/dear';
import { shoreGrainTile } from './grain';
import { shoreNetLevels } from './net';
import { grainIn, netIn, SURF_TILE_BYTES } from './surf-tiles';

export const makeSurfTiles = (): Float32Array<ArrayBuffer> => dearly('tiles of the surf', 'all seas', () => {
  const tiles = new Float32Array(Math.ceil(SURF_TILE_BYTES / 4));
  grainIn(tiles).set(shoreGrainTile());
  shoreNetLevels().forEach((level, n) => { netIn(tiles, n).set(level); });
  return tiles;
});
