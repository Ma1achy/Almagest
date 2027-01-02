import { StoredTable } from '../../picture/stored-table';
import { each } from '../../../../core/math/geometry/components';
import { dot, len, sub, type Vector3 } from '../../../../core/math/vec';
import { failed, succeeded, type Result } from '../../../../core/result';
import { airHead } from '../air/record';
import type { FlatSpace } from '../../debug-picture/scene';
import type { FlatView } from '../../debug-picture/view';
import {
  packLamp,
  placeVolumeOffsets,
  packLightGrid,
  VOLUME_BOUND_WORDS,
  VOLUME_FLAG_AIR_COUPLED,
  VOLUME_GRID_WORDS,
  VOLUME_LAMP_WORDS,
  VOLUME_LIGHT_STRIDE,
  VOLUME_NO_AIR,
  VOLUME_NO_GRID,
  VOLUME_TILE_WORDS,
  type VolumeBoundRecord,
  type VolumeSpace,
} from './layout';

export interface VolumeSweepJob {
  readonly boundIndex: number;
  readonly gridIndex: number;
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
}

export interface VolumeTiles {
  readonly count: number;
  readonly boundCount: number;
  readonly gridCount: number;
  readonly sweeps: readonly VolumeSweepJob[];
  readonly data: Float32Array<ArrayBuffer>[];
  readonly extras: Float32Array<ArrayBuffer>[];
  readonly airData: Float32Array<ArrayBuffer>;
}

export type VolumeTileFault = { readonly kind: 'volume-room'; readonly says: string };

interface ProjectedBound {
  readonly volume: VolumeBoundRecord;
  readonly frame: number;
  readonly leastM: Vector3;
  readonly eyeM: Vector3;
  readonly distanceM: number;
  readonly pixelRad: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

function projectBound(
  volume: VolumeBoundRecord,
  frame: number,
  view: FlatView,
  width: number,
  height: number,
): ProjectedBound | undefined {
  const eyeM = view.eye(frame);
  const leastM = sub(volume.leastM, eyeM);
  const { floats, stride } = view.rows;
  const axis = (start: number) => each(i => floats[frame * stride + start + i]!);
  const horizontal = axis(8), vertical = axis(12), back = axis(16), focal = floats[frame * stride + 11]!;
  const pixelRad = 1 / Math.max(focal, 1);
  if ((volume.flags & VOLUME_FLAG_AIR_COUPLED) !== 0 && volume.airData) {
    const distanceM = len(each(k => Math.max(leastM[k]!, -leastM[k]! - volume.sizeM[k]!, 0)));
    return { volume, frame, leastM, eyeM, distanceM, pixelRad, left: 0, right: width, top: 0, bottom: height };
  }
  let left = width, right = 0, top = height, bottom = 0;
  let front = false, behind = false;
  for (let corner = 0; corner < 8; corner++) {
    const point = each(k => leastM[k]! + ((corner >> k) & 1) * volume.sizeM[k]!);
    const depth = -dot(point, back);
    if (depth <= 0) { behind = true; continue; }
    front = true;
    const x = width / 2 + focal * dot(point, horizontal) / depth;
    const y = height / 2 + focal * dot(point, vertical) / depth;
    left = Math.min(left, Math.floor(x));
    right = Math.max(right, Math.ceil(x));
    top = Math.min(top, Math.floor(y));
    bottom = Math.max(bottom, Math.ceil(y));
  }
  if (!front) return;
  if (behind) { left = top = 0; right = width; bottom = height; }
  left = Math.max(0, left); right = Math.min(width, right);
  top = Math.max(0, top); bottom = Math.min(height, bottom);
  if (left >= right || top >= bottom) return;
  const distanceM = len(each(k => Math.max(leastM[k]!, -leastM[k]! - volume.sizeM[k]!, 0)));
  return { volume, frame, leastM, eyeM, distanceM, pixelRad, left, right, top, bottom };
}

export function volumeTiles(
  spaces: readonly FlatSpace[],
  view: FlatView,
  width: number,
  height: number,
  exposure: number,
  tilePx: number,
  limitBytes: number,
): Result<VolumeTiles, VolumeTileFault> {
  const visible: ProjectedBound[] = [];
  let tileCount = 0, lampCount = 0, gridCount = 0, lightCellVec4s = 0, airFloats = 0;
  let extraCount = 0;
  for (const [frame, space] of spaces.entries()) {
    const volumes = (space as Partial<VolumeSpace>).volumes;
    if (!volumes) continue;
    for (const volume of volumes) {
      if (volume.resident) return failed({ kind: 'volume-room', says: 'These cloud pages are on the chip. Read them through the picture in light.' });
      const hasAir = volume.airData !== undefined;
      if (hasAir !== ((volume.flags & VOLUME_FLAG_AIR_COUPLED) !== 0)) {
        return failed({ kind: 'volume-room', says: 'Air data and the coupling flag disagree. Supply the solved table together with its flag.' });
      }
      if (volume.airData && (volume.airData.length < airHead.rows * 4 || volume.airData.length % 4 !== 0)) {
        return failed({ kind: 'volume-room', says: 'The air table is incomplete. Pack the whole solved field in rows of four words.' });
      }
      if (volume.maxExtinctionPerM <= 0 && volume.maxEmissionPerM <= 0 && !hasAir) continue;
      const item = projectBound(volume, frame, view, width, height);
      if (!item) continue;
      visible.push(item);
      tileCount += Math.ceil((item.right - item.left) / tilePx) * Math.ceil((item.bottom - item.top) / tilePx);
      lampCount += volume.lamps.length;
      if (volume.lightGrid) {
        gridCount++;
        lightCellVec4s += volume.lightGrid.nx * volume.lightGrid.ny * volume.lightGrid.nz * VOLUME_LIGHT_STRIDE;
      }
      if (hasAir) airFloats += volume.airData!.length;
      if (volume.extras) extraCount = Math.max(extraCount, volume.extras.length);
    }
  }
  // source: VolumeTile, VolumeBound, VolumeLamp, VolumeLightGrid and vec4f light cell layouts in types.wgsl.
  const lengths = [
    Math.max(VOLUME_TILE_WORDS, tileCount * VOLUME_TILE_WORDS),
    Math.max(VOLUME_BOUND_WORDS, visible.length * VOLUME_BOUND_WORDS),
    Math.max(VOLUME_LAMP_WORDS, lampCount * VOLUME_LAMP_WORDS),
    Math.max(VOLUME_GRID_WORDS, gridCount * VOLUME_GRID_WORDS),
    Math.max(VOLUME_LIGHT_STRIDE * 4, lightCellVec4s * 4),
  ];
  const gone = visible.flatMap(({ volume: { extras = [] } }) => extras.filter(table => table instanceof StoredTable && !table.isHeld) as StoredTable[]);
  if (gone.length) {
    for (const table of gone) table.ask();
    return failed({ kind: 'volume-room', says: 'The tables of these clouds lie on the chip for the picture in light and are sent once more.' });
  }
  const extraLengths = Array<number>(extraCount).fill(0);
  for (const { volume } of visible) {
    if (!volume.extras) continue;
    for (let k = 0; k < volume.extras.length; k++) extraLengths[k]! += volume.extras[k]!.length;
  }
  const maxWords = Math.max(...lengths, ...extraLengths, airFloats);
  if (maxWords * 4 > limitBytes) {
    return failed({ kind: 'volume-room', says: 'Reduce the volume tile, light grid or record count to fit the storage limit.' });
  }
  const data = lengths.map(n => new Float32Array(n));
  const extras = extraLengths.map(n => new Float32Array(Math.max(4, n)));
  const airData = new Float32Array(Math.max(4, airFloats));
  const tiles = data[0]!, bounds = data[1]!, lamps = data[2]!, grids = data[3]!, cells = data[4]!;
  const tileWords = new Uint32Array(tiles.buffer);
  const boundWords = new Uint32Array(bounds.buffer);
  const lampWords = new Uint32Array(lamps.buffer);
  const gridWords = new Uint32Array(grids.buffer);
  if (visible.length === 0) {
    boundWords[20] = VOLUME_NO_GRID;
    boundWords[23] = VOLUME_NO_AIR;
  }

  visible.sort((a, b) => b.distanceM - a.distanceM);

  let nextTile = 0, nextLamp = 0, nextGrid = 0, nextCellVec4 = 0, nextAirFloat = 0;
  const sweeps: VolumeSweepJob[] = [];
  const extraOffsets = Array<number>(extraCount).fill(0);
  for (const [index, { volume, frame, leastM, eyeM, pixelRad, left, right, top, bottom }] of visible.entries()) {
    const lampFirst = nextLamp;
    for (const lamp of volume.lamps) {
      packLamp(lamps, lampWords, nextLamp * VOLUME_LAMP_WORDS, lamp);
      nextLamp++;
    }
    let gridIndex = VOLUME_NO_GRID;
    if (volume.lightGrid) {
      gridIndex = nextGrid;
      const g = volume.lightGrid;
      const cellCountVec4 = g.nx * g.ny * g.nz * VOLUME_LIGHT_STRIDE;
      packLightGrid(grids, gridWords, nextGrid * VOLUME_GRID_WORDS, g, nextCellVec4);
      if (g.cells && g.cells.length >= cellCountVec4 * 4) {
        cells.set(g.cells.subarray(0, cellCountVec4 * 4), nextCellVec4 * 4);
      } else {
        sweeps.push({ boundIndex: index, gridIndex: nextGrid, nx: g.nx, ny: g.ny, nz: g.nz });
        for (let c = 0; c < g.nx * g.ny * g.nz; c++) {
          const base = (nextCellVec4 + c * VOLUME_LIGHT_STRIDE) * 4;
          cells[base + 8] = g.skyNmgy[0] / (2 * Math.PI);
          cells[base + 9] = g.skyNmgy[1] / (2 * Math.PI);
          cells[base + 10] = g.skyNmgy[2] / (2 * Math.PI);
          cells[base + 11] = 1;
          cells[base + 15] = 1;
          cells[base + 19] = 1;
        }
      }
      nextCellVec4 += cellCountVec4;
      nextGrid++;
    }
    let airOffset = VOLUME_NO_AIR;
    if (volume.airData) {
      airOffset = nextAirFloat >> 2;
      airData.set(volume.airData, nextAirFloat);
      nextAirFloat += volume.airData.length;
    }
    const offsetsVec4 = extraOffsets.map(floats => floats >> 2);
    const recordFirst = volume.extras?.length ? offsetsVec4[0]! + volume.recordFirst : volume.recordFirst;
    if (volume.extras) {
      const slices: Float32Array[] = [];
      for (let k = 0; k < volume.extras.length; k++) {
        const src = volume.extras[k]!;
        const dst = extras[k]!;
        dst.set(src instanceof StoredTable ? src.data : src, extraOffsets[k]!);
        slices.push(dst.subarray(extraOffsets[k]!, extraOffsets[k]! + src.length));
        extraOffsets[k]! += src.length;
      }
      placeVolumeOffsets(volume, offsetsVec4.map(row => row * 4), slices[0]!);
    }
    const at = index * VOLUME_BOUND_WORDS;
    bounds.set([...leastM, volume.maxExtinctionPerM, ...volume.sizeM, volume.maxEmissionPerM,
      ...eyeM, volume.minStepM, ...volume.up, volume.surfaceM], at);
    boundWords.set([recordFirst, volume.recordCount, lampFirst, volume.lamps.length,
      gridIndex, volume.flags, volume.maxSteps, airOffset], at + 16);

    for (let y = top; y < bottom; y += tilePx) for (let x = left; x < right; x += tilePx) {
      tiles.set([x, y, Math.min(right, x + tilePx), Math.min(bottom, y + tilePx)], nextTile);
      tileWords.set([index, frame], nextTile + 4);
      tiles[nextTile + 6] = exposure;
      tiles[nextTile + 7] = pixelRad;
      nextTile += VOLUME_TILE_WORDS;
    }
  }
  return succeeded({ count: tileCount, boundCount: visible.length, gridCount, sweeps, data, extras, airData });
}
