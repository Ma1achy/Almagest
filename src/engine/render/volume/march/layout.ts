import type { Vector3 } from '../../../../core/math/vec';
import type { FlatSpace } from '../../debug-picture/scene';
import type { StoredTable } from '../../picture/stored-table';

export const VOLUME_NO_GRID = 0xffffffff;
export const VOLUME_NO_AIR = 0xffffffff;
export const VOLUME_FLAG_SPHERE_GROUND = 1;
export const VOLUME_FLAG_SELF_SHADOW = 2;
export const VOLUME_FLAG_MULTI_SCATTER = 4;
export const VOLUME_FLAG_AIR_COUPLED = 8;
export const VOLUME_FLAG_SEA_SURFACE = 16;
export const VOLUME_FLAG_SUN_DISC = 32;
export const VOLUME_FLAG_PORTED_SKY = 64;
export const VOLUME_LIGHT_STRIDE = 6;
export const VOLUME_TILE_WORDS = 8;
export const VOLUME_BOUND_WORDS = 24;
export const VOLUME_LAMP_WORDS = 8;
export const VOLUME_GRID_WORDS = 28;

export interface VolumeLampRecord {
  readonly direction: Vector3;
  readonly angularRadiusRad: number;
  readonly fluxNmgy: Vector3;
  readonly kind: 0 | 1;
}

export interface VolumeLightGridRecord {
  readonly originM: Vector3;
  readonly axisX: Vector3;
  readonly axisY: Vector3;
  readonly axisZ: Vector3;
  readonly sizeM: Vector3;
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly surfaceM: number;
  readonly baseM: number;
  readonly skyNmgy: Vector3;
  readonly groundNmgy: Vector3;
  readonly localReachM: number;
  readonly cells?: Float32Array;
}

export interface SkyRange { readonly id: number; readonly firstWord: number; readonly words: number }

export interface VolumeBoundRecord {
  readonly resident?: readonly SkyRange[];
  readonly leastM: Vector3;
  readonly sizeM: Vector3;
  readonly maxExtinctionPerM: number;
  readonly maxEmissionPerM: number;
  readonly minStepM: number;
  readonly up: Vector3;
  readonly surfaceM: number;
  readonly recordFirst: number;
  readonly recordCount: number;
  readonly lamps: readonly VolumeLampRecord[];
  readonly lightGrid?: VolumeLightGridRecord;
  readonly airData?: Float32Array;
  readonly flags: number;
  readonly maxSteps: number;
  readonly extras?: readonly (Float32Array | StoredTable)[];
  readonly offsets?: readonly VolumeOffset[];
  readonly sharedBillows?: boolean;
  readonly dense?: boolean;
  readonly live?: boolean;
  readonly turn?: 'comes' | 'goes';
}

export interface VolumeOffset {
  readonly word: number;
  readonly buffer: number;
  readonly wordsPerUnit: 1 | 2;
}

export function placeVolumeOffsets(record: VolumeBoundRecord, firstWord: readonly number[] | number, config: Float32Array) {
  if (!record.offsets) return;
  const words = new Uint32Array(config.buffer, config.byteOffset, config.length);
  for (const { word, buffer, wordsPerUnit } of record.offsets) {
    words[word] = words[word]! + (typeof firstWord === 'number' ? firstWord : firstWord[buffer]!) / wordsPerUnit;
  }
}

export interface VolumeSpace extends FlatSpace {
  readonly volumes: VolumeBoundRecord[];
  cloudsTurned?: number;
}

export function packLamp(target: Float32Array, words: Uint32Array, at: number, lamp: VolumeLampRecord) {
  target.set([...lamp.direction, lamp.angularRadiusRad, ...lamp.fluxNmgy], at);
  words[at + 7] = lamp.kind >>> 0;
}

export function packLightGrid(
  target: Float32Array,
  words: Uint32Array,
  at: number,
  grid: VolumeLightGridRecord,
  cellFirst: number,
) {
  target.set(grid.originM, at);
  words[at + 3] = cellFirst >>> 0;
  target.set(grid.axisX, at + 4);
  words[at + 7] = grid.nx >>> 0;
  target.set(grid.axisY, at + 8);
  words[at + 11] = grid.ny >>> 0;
  target.set(grid.axisZ, at + 12);
  words[at + 15] = grid.nz >>> 0;
  target.set([...grid.sizeM, grid.surfaceM], at + 16);
  target.set([...grid.skyNmgy, grid.localReachM], at + 20);
  target.set([...grid.groundNmgy, grid.baseM], at + 24);
}
