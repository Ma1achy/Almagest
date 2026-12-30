import { Table } from '../../../../core/memory/table';
import { attempt, failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { FlatSpace } from '../../debug-picture/scene';
import type { VolumeBlock } from '../../picture/volume-store';
import { placeVolumeOffsets, VOLUME_FLAG_PORTED_SKY, type VolumeSpace } from '../march/layout';
import { cloudInterval } from '../march/interval';
import box from '../march/box.wgsl?raw';
import { cloudGiverCode } from './laws';
import region from './region.wgsl?raw';

const cell = new Table('CLOUD_CELL', {
  least: ['xM', 'yM', 'zM', 'config:u32'],
  size: ['xM', 'yM', 'zM', 'minStepM'],
} as const);

export const cloudModules = [box, cell.wgsl(), cloudGiverCode(region), ...cloudInterval];

export function cloudBlock(space: FlatSpace, address: string, revision: number): Answer<{ block: VolumeBlock; count: number } | undefined> {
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
  const placed = new Set<number>();
  for (const [i, record] of records.entries()) {
    const at = placements[i]!;
    const config = at[0]! / 4;
    const [xM, yM, zM] = record.leastM;
    const [dx, dy, dz] = record.sizeM;
    cell.write({ least: { xM, yM, zM, config }, size: { xM: dx, yM: dy, zM: dz, minStepM: record.minStepM } }, data, i * cell.rows);
    if (placed.has(config)) continue;
    placed.add(config);
    placeVolumeOffsets(record, at, data.subarray(at[0]!));
  }
  return succeeded({ count, block: { key: 'clouds/' + address, revision, data } });
}
