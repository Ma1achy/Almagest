import { Table } from '../../../../core/memory/table';
import { attempt, failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { FlatSpace } from '../../debug-picture/scene';
import { StoredTable } from '../../picture/stored-table';
import type { VolumeBlock, VolumePointer } from '../../picture/volume-store';
import { VOLUME_FLAG_PORTED_SKY, type VolumeBoundRecord, type VolumeSpace } from '../march/layout';
import { cloudInterval, steamInterval } from '../march/interval';
import box from '../march/box.wgsl?raw';
import { cloudGiverCode, steamGiverCode } from './laws';
import region from './region.wgsl?raw';

const cell = new Table('CLOUD_CELL', {
  least: ['xM', 'yM', 'zM', 'config:u32'],
  size: ['xM', 'yM', 'zM', 'minStepM'],
  joined: ['faces', 'turn', 'pad2', 'pad3'],
} as const);

export const CLOUD_CELL_WORDS = cell.rows * 4;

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
  const count = records.length, near = new Map<Float32Array, number>(), stored = new Set<VolumeBlock>(), ranges = new Map<string, VolumeBlock>();
  let billows: Float32Array | StoredTable | undefined, words = count * CLOUD_CELL_WORDS;
  const named: (readonly (Float32Array | StoredTable)[])[] = [];
  for (const record of records) {
    if (!record.offsets || record.extras?.length !== (record.resident ? 1 : 5))
      return failed({ kind: 'part-not-in-yet', what: 'Cloud data at ' + address });
    const own = record.extras.map((data, i) => record.sharedBillows && i === 2 ? billows ??= data : data);
    for (const table of own) {
      if (table instanceof StoredTable) stored.add(table);
      else if (!near.has(table)) { near.set(table, words); words += table.length; }
    }
    if (own[0] instanceof StoredTable) return failed({ kind: 'outside-law', law: 'the head of a cloud', says: 'A head is small and lies with its cloud.' });
    named.push(own);
  }
  const made = attempt(() => new Float32Array(4 * Math.ceil(words / 4)),
    why => ({ kind: 'not-loaded' as const, face: 'clouds', why: address + ' ' + String(why) }));
  if (!made.ok) return made;
  const data = made.value, heads = new Uint32Array(data.buffer), pointers: VolumePointer[] = [];
  for (const [table, first] of near) data.set(table, first);
  const placed = new Set<number>(), joined = joinedFaces(records);
  for (const [i, record] of records.entries()) {
    const own = named[i]!, head = near.get(own[0] as Float32Array)!, config = head / 4;
    const [xM, yM, zM] = record.leastM;
    const [dx, dy, dz] = record.sizeM;
    cell.write({ least: { xM, yM, zM, config }, size: { xM: dx, yM: dy, zM: dz, minStepM: record.minStepM }, joined: { faces: joined[i]!, turn: record.turn ? TURNS[record.turn] : 0, pad2: 0, pad3: 0 } }, data, i * cell.rows);
    if (placed.has(config)) continue;
    placed.add(config);
    for (const { word, buffer, wordsPerUnit } of record.offsets!) {
      if (record.resident) {
        const range = record.resident[buffer];
        if (!range) return failed({ kind: 'part-not-in-yet', what: 'Sky range at ' + address });
        const key = 'sky/' + range.id + '/' + range.firstWord;
        ranges.set(key, { key, revision: 0, data: new Float32Array(), room: range.words / 4, source: range });
        pointers.push({ word: head + word, base: heads[head + word]!, wordsPerUnit, table: key, at: -range.firstWord });
        continue;
      }
      const table = own[buffer]!, where = table instanceof StoredTable ? { table: table.key, at: 0 } : { at: near.get(table)! };
      pointers.push({ word: head + word, base: heads[head + word]!, wordsPerUnit, ...where });
    }
  }
  return succeeded({ count, steam: records.every(record => record.dense), ...records.some(record => record.live) && { live: records }, block: { key: 'clouds/' + address, revision, data, pointers, sky: true, tables: [...stored, ...ranges.values()] } });
}
