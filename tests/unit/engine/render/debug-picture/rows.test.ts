import { recording } from '../gpu/recording';
import { describe, expect, it } from 'vitest';
import { FlatRows, joinedSpans } from '../../../../../src/engine/render/debug-picture/rows';
import { uploadRows } from '../../../../../src/engine/render/debug-picture/rows/upload.gpu';

function line(stride = 1) {
  const maker = new FlatRows(stride), page = new FlatRows(stride);
  let chip = new Uint32Array(0);
  const queue = recording<GPUQueue>({ writeBuffer(_: unknown, at: number, from: ArrayBuffer, start: number, size: number) {
    chip.set(new Uint32Array(from.slice(start, start + size)), at / 4);
  } });
  return {
    page,
    answer(rows: number[], taken: number[] = [], before = rows.length) {
      const write = (all: number[]) => { for (const v of all) {
        const at = maker.next();
        for (let k = 0; k < stride; k++) if (maker.words[at + k] !== v + k) { maker.words[at + k] = v + k; maker.dirty(at + k); }
      } };
      maker.clear();
      write(rows.slice(0, before));
      write(taken);
      maker.discardAfter(before);
      write(rows.slice(before));
      const edit = maker.take();
      if (edit) page.apply(edit);
    },
    draw(renew = false) {
      const need = page.count * stride, fresh = renew || need > chip.length;
      if (fresh) chip = new Uint32Array(Math.max(need, renew ? chip.length : 2 * chip.length)).fill(0xdead);
      const bytes = uploadRows(page, queue, {} as GPUBuffer, fresh);
      return { rows: [...chip.subarray(0, need)].filter((_, i) => i % stride === 0), bytes };
    },
  };
}

describe('rows on their way to the chip', () => {
  it('go as one where they lie near, the nearest first, until what lies between is a quarter of what changed', () => {
    expect([...joinedSpans(Uint32Array.of(100, 140, 0, 40, 150, 190, 5000, 5040, 45, 50))]).toEqual([0, 50, 100, 190, 5000, 5040]);
    expect([...joinedSpans(Uint32Array.of(8, 12, 0, 10))]).toEqual([0, 12]);
    expect([...joinedSpans(new Uint32Array(0))]).toEqual([]);
  });
  it('arrive when two answers come before a picture, the second shorter', () => {
    const l = line();
    l.answer([1, 2, 3, 4]); l.draw();
    l.answer([1, 2, 30, 40]);
    l.answer([1, 2]); expect(l.draw().rows).toEqual([1, 2]);
    l.answer([1, 2, 30, 40]); expect(l.draw().rows).toEqual([1, 2, 30, 40]);
  });
  it('arrive when the buffer was made anew while the list was short', () => {
    const l = line();
    l.answer([1, 2, 3, 4]); l.draw();
    l.answer([1]); l.draw(true);
    l.answer([1, 2, 3, 4]); expect(l.draw().rows).toEqual([1, 2, 3, 4]);
  });
  it('are not sent twice, and what is owed past the end asks for no picture', () => {
    const l = line();
    l.answer([1, 2, 3, 4]); expect(l.draw().bytes).toBe(16); expect(l.draw().bytes).toBe(0);
    l.answer([1, 2, 30, 40]); l.answer([1, 2]); l.draw();
    expect(l.page.changed).toBe(false);
  });
  it('arrive where a level that failed had written, also a true 0', () => {
    const l = line();
    l.answer([1, 2, 3]); l.draw();
    l.answer([1, 0, 3], [7, 8, 9], 1); expect(l.draw().rows).toEqual([1, 0, 3]);
    l.answer([1], [5, 6], 1); expect(l.draw().rows).toEqual([1]);
    l.answer([1, 5, 6]); expect(l.draw().rows).toEqual([1, 5, 6]);
  });
  it('are always those of the last answer, whatever comes between', () => {
    let seed = 7;
    const dice = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (const stride of [1, 3]) {
      const l = line(stride);
      let rows: number[] = [];
      for (let i = 0; i < 4000; i++) {
        rows = Array.from({ length: dice(24) }, (_, k) => dice(4) ? 10 * k + 100 * dice(3) : 0);
        l.answer(rows, Array.from({ length: dice(6) }, () => 10 * dice(9)), dice(rows.length + 1));
        if (!dice(3)) expect(l.draw(!dice(9)).rows).toEqual(rows);
      }
    }
  });
});

it('has room for a quarter more than it is first asked for, so that a few more make no new table', () => {
  const rows = new FlatRows(12);
  rows.reserve(34183);
  const { allocatedBytes } = rows;
  rows.reserve(42000);
  expect(rows.allocatedBytes).toBe(allocatedBytes);
});

it('sends many small changes near each other in few writes', () => {
  const rows = new FlatRows(8), writes: number[] = [];
  const queue = recording<GPUQueue>({ writeBuffer(...[, at]: unknown[]) { writes.push(at as number); } });
  for (let i = 0; i < 100_000; i++) rows.next();
  uploadRows(rows, queue, {} as GPUBuffer, true);
  writes.length = 0;
  for (let i = 0; i < 100_000; i += 10) { rows.words[8 * i] = 1; rows.dirty(8 * i); }
  rows.dirty(0);
  uploadRows(rows, queue, {} as GPUBuffer, false);
  expect(writes).toEqual([0]);
});

it('tells a new version only when a word has changed', () => {
  const maker = new FlatRows(2), page = new FlatRows(2);
  const answer = (rows: number[]) => {
    maker.clear();
    for (const v of rows) {
      const at = maker.next();
      if (maker.words[at] === v) continue;
      maker.words[at] = v;
      maker.dirty(at);
    }
    const edit = maker.take();
    if (edit) page.apply(edit);
    return page.version;
  };
  const first = answer([3, 4, 5]);
  expect(answer([3, 4, 5])).toBe(first);
  expect(answer([3, 9, 5])).toBeGreaterThan(first);
});
