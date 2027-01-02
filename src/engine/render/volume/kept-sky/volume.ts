import type { Vector3 } from '../../../../core/math/vec';
import type { CustomVolumeGiver } from '../../picture/contract';
import type { VolumeBlock } from '../../picture/volume-store';
import { CELL_ROWS, FACE_ROWS, SLOT_ROWS } from './grid';
import { KEPT_SKY_HOOK } from './part';
import { BYTES_A_TILE, COARSE_SLOTS, ROWS_A_TILE } from './tiles';

export const SKY_GRID = 'kept sky/grid', SKY_TILES = 'kept sky/tiles', SKY_FINER = 'kept sky/finer tiles', SKY_MORE = 'kept sky/more finer tiles';
// source: OURS, 74 MB: the 804 tiles of a view at 1920 x 1080 and 60 degrees, the ring round it and the coarse sky
const MOST_SLOTS = 1024;
// source: OURS, a galaxy and its nebulae need the rest of what a device binds at once
const SHARE_OF_DEVICE = 1 / 4;
export const skySlots = (deviceBytes: number): number => Math.max(COARSE_SLOTS, Math.min(MOST_SLOTS, Math.floor(SHARE_OF_DEVICE * deviceBytes / BYTES_A_TILE)));
// source: OURS, 4.7 MB and a texel of six pixels at 1920 x 1080; with less the coarse sky stays until there is room
const LEAST_FINER = 64;
// source: MEASURED on an M3, 2 January 2027: a table that grew from 192 to 256 MB held the chip for 128 ms, so the finer tiles take the room that is left in the table and never make it grow
export function finerFits(roomBytes: number, heldBytes: number, slots: number): number {
  const fits = Math.min(slots - COARSE_SLOTS, Math.floor((roomBytes - heldBytes) / BYTES_A_TILE));
  return fits >= Math.min(LEAST_FINER, slots - COARSE_SLOTS) ? Math.max(0, fits) : 0;
}
// source: OURS, how many finer tiles there is room for, and how many more since room came free later: those that stand are never moved for it, and it is taken once, where it at least doubles them
export type FinerRooms = readonly [number, number];
export const NO_FINER: FinerRooms = [0, 0];
export function finerRooms([first, more]: FinerRooms, roomBytes: number, heldBytes: number, slots: number): FinerRooms {
  if (!first) return [finerFits(roomBytes, heldBytes, slots), 0];
  const left = slots - COARSE_SLOTS - first, comes = more || left < LEAST_FINER ? 0 : Math.min(left, Math.floor((roomBytes - heldBytes) / BYTES_A_TILE));
  return comes >= Math.max(LEAST_FINER, Math.min(left, first)) ? [first, comes] : [first, more];
}
// source: OURS, a view straight at a cube's corner takes 2048 tiles, and the rectangles round them at most twice that
export const MOST_CELLS = 4096;
export const gridRoom = (slots: number): number => 1 + 6 * FACE_ROWS + MOST_CELLS * CELL_ROWS + slots * SLOT_ROWS;

const block = (key: string, room: number): VolumeBlock => ({ key, revision: 1, room, data: new Float32Array(4) });
// source: OURS, kept in ascending distance: what is nearer than this belongs to the system and is drawn as itself
export const SKY_FROM_M = 1e14;
const SKY_TO_M = 1e30;
// source: OURS, in units of a galaxy's scene, wider than any galaxy, so that the eye always stands in it
export const SKY_RADIUS = 64;

export const skyVolume = (address: string, frame: number, unitM: number, radius: number, slots: number, [finer, more]: FinerRooms = [slots - COARSE_SLOTS, 0]): CustomVolumeGiver => {
  const least: Vector3 = [-radius, -radius, -radius];
  return {
    kind: 'custom-volume', address: address + '>kept sky', frame, unitM, hookId: KEPT_SKY_HOOK, least, edge: 2 * radius,
    params: [SKY_FROM_M, SKY_TO_M, finer, 0], blocks: [block(SKY_GRID, gridRoom(slots)), block(SKY_TILES, COARSE_SLOTS * ROWS_A_TILE), ...finer ? [block(SKY_FINER, finer * ROWS_A_TILE)] : [], ...more ? [block(SKY_MORE, more * ROWS_A_TILE)] : []],
  };
};
