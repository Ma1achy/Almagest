import { expect, it } from 'vitest';
import { childFrame, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { airHost, keptClouds } from '../../../../../src/engine/render/volume/air/part';
import { VOLUME_FLAG_PORTED_SKY, type VolumeBoundRecord, type VolumeSpace } from '../../../../../src/engine/render/volume/march/layout';
import { StoredTable } from '../../../../../src/engine/render/picture/stored-table';
import { VolumeStore, type VolumeWrite } from '../../../../../src/engine/render/picture/volume-store';
import type { FlatFrame } from '../../../../../src/engine/render/frame/hosts';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { valueOf } from '../../../names/value';

const frame = childFrame(universeFrame(), { id: 'world', kind: 'body', unitPc: 1 });
const record = (leastM: VolumeBoundRecord['leastM']): VolumeBoundRecord => ({ leastM, sizeM: [1, 1, 1], maxExtinctionPerM: 1, maxEmissionPerM: 0, minStepM: 0, up: [0, 0, 1],
  surfaceM: 1, recordFirst: 0, recordCount: 1, lamps: [], flags: VOLUME_FLAG_PORTED_SKY, maxSteps: 1, offsets: [], extras: Array.from({ length: 5 }, () => new Float32Array(4)) });
const space = (...volumes: VolumeBoundRecord[]): VolumeSpace => ({ cell: [0, 0, 0], frame, volumes });

it('copies clouds again only when they have changed, so that a standing sky is not sent to the chip each frame', () => {
  const held = keptClouds(), one = record([0, 0, 0]), read = (from: VolumeSpace) => { held.begin(); return valueOf(held.of(from, 'world'))!.block; };
  const first = read(space(one));
  expect(read(space(one))).toBe(first);
  const next = read(space(one, record([2, 0, 0])));
  expect(next).not.toBe(first);
  expect(next.revision).toBeGreaterThan(first.revision);
});

it('takes a sky over to the page once, and there it stays the same sky while its answers go on', () => {
  const worker = new FlatScene(), page = new FlatScene(), held = keptClouds(), one = record([0, 0, 0]), two = record([2, 0, 0]);
  let missed = false;
  const answer = (...volumes: VolumeBoundRecord[]) => {
    worker.clear();
    worker.spaces.splice(0, Infinity, { ...space(...volumes), airColumns: [{ address: 'world' }] } as VolumeSpace);
    const spaces = worker.takeSpaces(), news = worker.volumes.take([], missed), sent = structuredClone({ spaces, edits: [], volumes: news });
    page.apply(sent);
    held.begin();
    const lit = airHost().wouldLight!({ scene: page } as unknown as FlatFrame);
    return { lit, block: valueOf(held.of(page.spaces[0]!, 'world'))!.block, tables: sent.volumes.blocks.length, spaces: page.spaces as VolumeSpace[] };
  };
  const first = answer(one), again = answer(one), both = answer(one, two), last = answer(two);
  expect([first, again, both, last].map(({ tables }) => tables)).toEqual([5, 0, 5, 0]);
  expect(first.spaces[0]!.volumes).toEqual([two]);
  expect(again.block).toBe(first.block);
  expect(again.lit, 'so that its light is not begun again').toEqual(first.lit);
  expect(both.lit).not.toEqual(again.lit);
  expect(both.block.revision).toBeGreaterThan(first.block.revision);
  expect(last.block.revision).toBeGreaterThan(both.block.revision);
  missed = true;
  expect(answer(two).tables, 'an answer that the page has missed is sent whole').toBe(5);
});

it('lets a large table go once the chip has it, moves nothing of it when the sky beside it changes, and asks for it where it is gone', () => {
  const fields = new Float32Array(1 << 18).fill(7), sky: VolumeBoundRecord = { ...record([0, 0, 0]), offsets: [{ word: 1, buffer: 4, wordsPerUnit: 1 }, { word: 2, buffer: 1, wordsPerUnit: 2 }], extras: [new Float32Array(4), Float32Array.of(3, 3), ...[0, 0].map(() => new Float32Array(1)), fields] };
  const worker = new FlatScene(), page = new FlatScene(), held = keptClouds(), store = new VolumeStore().sky, chip = new Float32Array(1 << 20);
  store.staged = true;
  const answer = (full: boolean, ...volumes: VolumeBoundRecord[]) => {
    worker.clear();
    worker.spaces.splice(0, Infinity, space(...volumes));
    const spaces = worker.takeSpaces();
    page.apply(structuredClone({ spaces, edits: [], volumes: worker.volumes.take([], full) }));
  };
  const drawn = () => {
    held.begin();
    const { block } = valueOf(held.of(page.spaces[0]!, 'world'))!;
    if (store.lacks([block])) return undefined;
    store.begin(); const first = store.place(block); store.end();
    let sent = 0;
    const write = ({ vec4, data }: VolumeWrite) => { chip.set(data, 4 * vec4); sent += data.length; };
    while (store.waits) store.stage(1 << 18).forEach(write);
    store.settle();
    for (const one of store.writes()) write(one);
    const words = new Uint32Array(chip.buffer), head = 4 * first + 4 * words[4 * first + 3]!;
    return { sent, read: [chip[words[head + 1]!], chip[words[head + 1]! + fields.length - 1], chip[2 * words[head + 2]!]] };
  };
  const tables = () => [...(page.spaces as VolumeSpace[])[0]!.volumes[0]!.extras!].filter((table): table is StoredTable => table instanceof StoredTable);
  answer(false, sky);
  expect(tables().map(({ isHeld, length }) => [isHeld, length])).toEqual([[true, fields.length]]);
  const first = drawn()!;
  expect(first.read).toEqual([7, 7, 3]);
  expect(first.sent).toBeGreaterThan(fields.length);
  expect(tables().map(({ isHeld, length }) => [isHeld, length])).toEqual([[false, fields.length]]);
  answer(false, sky, record([2, 0, 0]));
  const beside = drawn()!;
  expect(beside.read).toEqual([7, 7, 3]);
  expect(beside.sent).toBeLessThan(200);
  store.clear();
  chip.fill(0);
  expect(drawn()).toBeUndefined();
  expect(page.volumes.wanted).toEqual([tables()[0]!.key]);
  worker.volumes.sendAgain(page.volumes.wanted);
  answer(false, sky, record([2, 0, 0]));
  expect(page.volumes.wanted).toEqual([]);
  expect(drawn()!.read).toEqual([7, 7, 3]);
  expect(tables()[0]!.isHeld).toBe(false);
  answer(true, sky, record([2, 0, 0]));
  expect(drawn()!.sent, 'what the chip has is not sent to it again').toBeLessThan(200);
  expect(tables()[0]!.isHeld).toBe(false);
});
