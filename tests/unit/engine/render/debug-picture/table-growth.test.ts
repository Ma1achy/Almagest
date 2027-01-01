import { afterEach, expect, it, vi } from 'vitest';
import { FlatRows, type FlatEdits } from '../../../../../src/engine/render/debug-picture/rows';
import { RowsAhead } from '../../../../../src/engine/render/debug-picture/rows/ahead.gpu';
import { RowTable, prepareRowTables, rowsNeedRoom } from '../../../../../src/engine/render/debug-picture/rows/upload.gpu';
import { CopyBudget } from '../../../../../src/engine/render/memory/room';
import { freeRetired } from '../../../../../src/engine/render/gpu/memory/retired.gpu';
import { strictGpuDevice } from '../picture/strict-device';

afterEach(() => vi.unstubAllGlobals());

it('holds even a one-word edit until the previous rows are whole in their new table', () => {
  const { device, encoder } = strictGpuDevice();
  const rows = new FlatRows(1), table = new RowTable(device, 'Ground relief'), count = 2 << 20;
  rows.upTo(count);
  rows.words.fill(57);
  table.send(rows);
  const old = table.buffer!;
  const ahead = new RowsAhead<{ edits: FlatEdits[] }>(() => device, () => device.limits.maxStorageBufferBindingSize,
    () => [0], [], edits => rowsNeedRoom([rows], edits));
  const extra = { count: count + 1, data: Uint32Array.of(61), spans: Uint32Array.of(count, count + 1) };
  expect(ahead.hold({ edits: [extra] })).toBe(true);
  const next = (atS: number) => ahead.next(0, edits => !prepareRowTables([rows], edits, new CopyBudget(), atS).waiting);
  expect(next(1)).toBeUndefined();
  expect(table.buffer).toBe(old);
  expect(rows.count).toBe(count);
  rows.words[0] = 43;
  rows.dirty(0, 1);
  expect(table.send(rows)).toBe(4);
  const ready = next(2)!;
  expect(ready.news.edits[0]).toBe(extra);
  rows.apply(ready.news.edits[0]!);
  expect(table.send(rows)).toBe(4);
  expect(table.buffer).not.toBe(old);
  const copies = encoder.copyBufferToBuffer.mock.calls;
  expect(copies.map(call => call[4])).toEqual([4 << 20, 4 << 20]);
  const [from, , to] = copies[0]!;
  expect(new Uint32Array(from.data)[0]).toBe(43);
  const words = new Uint32Array(to.data);
  expect([words[0], words[count - 1], words[count]]).toEqual([43, 57, 61]);
  freeRetired(device);
  expect(from.destroyed).toBe(true);
  expect(to.destroyed).toBe(false);
  rows.discardAfter(1);
  table.send(rows);
  next(3);
  next(62.99);
  expect(table.buffer).toBe(to);
  next(63);
  expect(table.buffer!.size).toBeLessThan(4 << 20);
  table.destroy();
});

it('keeps staged words through another edit and until their rows are shown', () => {
  const { device } = strictGpuDevice(), rows = new FlatRows(1), table = new RowTable(device, 'Rows that wait');
  const ahead = new RowsAhead<{ edits: FlatEdits[] }>(() => device, () => device.limits.maxStorageBufferBindingSize,
    () => [0], [], undefined, true);
  const stage = (edit: FlatEdits) => {
    expect(ahead.hold({ edits: [edit] })).toBe(true);
    const next = ahead.next();
    expect(next?.ahead?.[0]).toBeDefined();
    rows.apply(edit, next?.ahead?.[0]);
  };
  stage({ count: 3, spans: Uint32Array.of(0, 5), data: Uint32Array.of(1, 2, 3, 4, 5) });
  stage({ count: 3, spans: Uint32Array.of(1, 2), data: Uint32Array.of(6) });
  device.queue.writeBuffer = vi.fn();
  table.send(rows, 4 * 5);
  expect(device.queue.writeBuffer).not.toHaveBeenCalled();
  expect(rows.ahead?.runs.map(({ from, to }) => [from, to])).toEqual([[3, 5]]);
  rows.apply({ count: 5, spans: new Uint32Array(), data: new Uint32Array() });
  table.send(rows);
  expect(device.queue.writeBuffer).not.toHaveBeenCalled();
  expect(rows.ahead).toBeUndefined();
  table.destroy();
});
