import { Table } from '../../../../core/memory/table';
import { attempt, failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { FlatSpace } from '../../debug-picture/scene';
import type { VolumeBlock } from '../../picture/volume-store';
import { placeVolumeOffsets, VOLUME_FLAG_PORTED_SKY, type VolumeBoundRecord, type VolumeSpace } from '../march/layout';
import { cloudInterval, steamInterval } from '../march/interval';
import box from '../march/box.wgsl?raw';
import { cloudGiverCode, steamGiverCode } from './laws';
import region from './region.wgsl?raw';

const cell = new Table('CLOUD_CELL', {
  least: ['xM', 'yM', 'zM', 'config:u32'],
  size: ['xM', 'yM', 'zM', 'minStepM'],
  joined: ['faces', 'turn', 'pad2', 'pad3'],
} as const);

// source: region.wgsl, a ray reads the sky that comes or the one that goes, and every other cloud
const TURNS = { comes: 1, goes: 2 } as const;

export function joinedFaces(boxes: readonly Pick<VolumeBoundRecord, 'leastM' | 'sizeM'>[]): number[] {
  const place = (atM: readonly number[], edgeM: number) => [edgeM, ...atM.map(x => Math.floor(x / edgeM))].join('/');
  const middle = ({ leastM, sizeM }: typeof boxes[number]) => leastM.map((x, i) => x + sizeM[i]! / 2);
  const held = new Map(boxes.map(box => [place(middle(box), box.sizeM[0]), box])), edgesM = [...new Set(boxes.map(({ sizeM }) => sizeM[0]))];
  const holds = (atM: readonly number[]) => edgesM.some(edgeM => {
    const box = held.get(place(atM, edgeM));
    return box && atM.every((x, i) => x >= box.leastM[i]! && x < box.leastM[i]! + box.sizeM[i]!);
  });
  return boxes.map(box => [-1, 1].reduce((bits, side, high) => [0, 1, 2].reduce((sum, axis) => {
    const beyondM = middle(box);
    beyondM[axis]! += side * 0.501 * box.sizeM[axis]!;
    return sum | Number(holds(beyondM)) << (3 * high + axis);
  }, bits), 0));
}

export const cloudModules = [box, cell.wgsl(), cloudGiverCode(region), ...cloudInterval];
export const steamModules = [box, cell.wgsl(), steamGiverCode(region), ...steamInterval];

export function cloudBlock(space: FlatSpace, address: string, revision: number): Answer<{ block: VolumeBlock; count: number; steam: boolean; live?: readonly Pick<VolumeBoundRecord, 'up' | 'surfaceM' | 'dense'>[] } | undefined> {
  const records = (space as Partial<VolumeSpace>).volumes?.filter(v => v.flags & VOLUME_FLAG_PORTED_SKY);
  if (!records?.length) return succeeded(undefined);
  const count = records.length;
  let words = count * cell.rows * 4;
  const offsets = new Map<Float32Array, number>();
  let billows: number | undefined;
  const placements: number[][] = [];
  for (const record of records) {
    if (!record.offsets || record.extras?.length !== 5)
      return failed({ kind: 'part-not-in-yet', what: 'Cloud data at ' + address });
    placements.push(record.extras.map((data, i) => {
      const shared = record.sharedBillows && i === 2;
      if (shared && billows !== undefined) return billows;
      const first = offsets.get(data);
      if (first !== undefined) return first;
      const at = words;
      if (shared) billows = at;
      offsets.set(data, at);
      words += data.length;
      return at;
    }));
  }
  const made = attempt(() => new Float32Array(words),
    why => ({ kind: 'not-loaded' as const, face: 'clouds', why: address + ' ' + String(why) }));
  if (!made.ok) return made;
  const data = made.value;
  for (const [source, first] of offsets) data.set(source, first);
  const placed = new Set<number>(), joined = joinedFaces(records);
  for (const [i, record] of records.entries()) {
    const at = placements[i]!;
    const config = at[0]! / 4;
    const [xM, yM, zM] = record.leastM;
    const [dx, dy, dz] = record.sizeM;
    cell.write({ least: { xM, yM, zM, config }, size: { xM: dx, yM: dy, zM: dz, minStepM: record.minStepM }, joined: { faces: joined[i]!, turn: record.turn ? TURNS[record.turn] : 0, pad2: 0, pad3: 0 } }, data, i * cell.rows);
    if (placed.has(config)) continue;
    placed.add(config);
    placeVolumeOffsets(record, at, data.subarray(at[0]!));
  }
  return succeeded({ count, steam: records.every(record => record.dense), ...records.some(record => record.live) && { live: records }, block: { key: 'clouds/' + address, revision, data } });
}
