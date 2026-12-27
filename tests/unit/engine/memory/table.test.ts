import { afterEach, describe, expect, test, vi } from 'vitest';
import { Table, withRows } from '../../../../src/engine/memory/table';

const shape = { front: ['radius', 'used'], map: ['x', 'y', 'size', 'left:u32'], turns: 2, lastOne: ['a', 'b', 'c', 'd'] } as const;
const T = new Table('REG', shape);
const values = { front: { radius: 1, used: 2 }, map: { x: 3, y: 4, size: 5, left: 0xffffffff }, turns: [1, 2, 3, 4, 5, 6, 7, 8], lastOne: { a: 9, b: 10, c: 11, d: 12 } };
afterEach(() => vi.restoreAllMocks());

describe('a table declared once', () => {
  test('places rows and numbers in order', () => {
    expect(T.at).toEqual({ front: 0, map: 1, turns: 2, lastOne: 4 });
    expect(T.rows).toBe(5);
    expect(T.float('map', 'size')).toBe(6);
    expect(T.float('map', 'left')).toBe(7);
    expect(T.byte(10, 'lastOne', 'b')).toBe(16 * 14 + 4);
    expect(() => T.float('turns', 'x' as never)).toThrow(/has no/);
  });
  test('writes by name and keeps the bits of whole numbers', () => {
    const out = T.write(values, new Float32Array(4 * 7), 1);
    expect([...out.subarray(4, 11)]).toEqual([1, 2, 0, 0, 3, 4, 5]);
    expect(new Uint32Array(out.buffer)[11]).toBe(0xffffffff);
    expect([...out.subarray(12, 24)]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect([...out.subarray(0, 4), ...out.subarray(24)]).toEqual(Array(8).fill(0));
    // A run given as floats may hold whole numbers; a NaN among them must keep its bits.
    const bits = new Uint32Array(8).fill(0xffc12345), kept = T.write({ ...values, turns: new Float32Array(bits.buffer) });
    expect([...new Uint32Array(kept.buffer, 32, 8)]).toEqual([...bits]);
  });
  test('a patch is the same bytes as the whole table, at the place the declaration gives', () => {
    const whole = T.write(values), { first, data } = T.patch({ map: values.map, turns: values.turns });
    const at = T.byte(0, first), n = data.byteLength;
    expect([...new Uint8Array(data.buffer)]).toEqual([...new Uint8Array(whole.buffer, at, n)]);
    expect(() => T.patch({ front: values.front, turns: values.turns })).toThrow(/follow one another/);
  });
  test('some numbers of a row leave the others alone', () => {
    expect(T.part(10, 'map', { y: 4, size: 5 })).toEqual({ byte: 16 * 11 + 4, data: Float32Array.of(4, 5) });
    expect([...new Uint32Array(T.part(0, 'map', { left: 0xffffffff }).data.buffer)]).toEqual([0xffffffff]);
    expect(() => T.part(0, 'map', { x: 1, size: 2 })).toThrow(/follow one another/);
    expect(() => T.part(0, 'map', { z: 1 } as never)).toThrow(/follow one another/);
  });
  test('some rows go to their places and leave the others', () => {
    const out = T.writeSome({ lastOne: values.lastOne, front: values.front }, new Float32Array(20).fill(7));
    expect([...out]).toEqual([1, 2, 7, 7, ...Array(12).fill(7), 9, 10, 11, 12]);
    expect(() => T.writeSome({ nowhere: [1] } as never, out)).toThrow(/no row/);
  });
  test('a missing value stops the making of a table, but not a frame', () => {
    const { used: _, ...front } = values.front, short = { ...values, front } as never;
    expect(() => T.write(short)).toThrow("no value for 'used' in row 'front'");
    expect(() => T.write({ ...values, turns: [1] })).toThrow('takes 8 numbers, not 1');
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (let i = 0; i < 3; i++) expect([...T.patch({ front } as never).data]).toEqual([1, 0, 0, 0]);
    expect(said).toHaveBeenCalledTimes(1);
  });
  test('a row more moves those after it and nothing else', () => {
    const more = new Table('REG', { front: shape.front, map: shape.map, added: 1, turns: 2, lastOne: shape.lastOne });
    expect(more.at).toMatchObject({ front: 0, map: 1, turns: 3, lastOne: 5 });
    expect(more.wgsl()).toContain('const REG_LAST_ONE: u32 = 5u;');
  });
  test('refuses names that would meet in the shader, and rows of more than four', () => {
    expect(() => new Table('A', { lastOne: ['a'], lastONe: ['a'] })).not.toThrow();
    expect(() => new Table('A', { rows: ['a'] })).toThrow(/taken/);
    expect(() => new Table('A', { a: ['a', 'b', 'c', 'd', 'e'] })).toThrow(/one to four/);
    expect(() => new Table('A', { a: ['b', 'b:u32'] })).toThrow(/one to four/);
  });
  test('its constants go between the marks, again and again the same', () => {
    const text = 'fn a() {}\n// rows of REG: written by tools/rows/write.mjs, do not edit\nold\n// end of the rows of REG\nfn b() {}\n', once = withRows(text, T);
    expect(once).toContain('const REG_ROWS: u32 = 5u;\nconst REG_FRONT: u32 = 0u;  // radius, used\n');
    expect(once).not.toContain('old');
    expect(once.startsWith('fn a() {}\n') && once.endsWith('\nfn b() {}\n')).toBe(true);
    expect(withRows(once, T)).toBe(once);
    // Another table whose prefix begins the same stands beside it.
    const beside = `${text}// rows of REG_TWO: written by tools/rows/write.mjs, do not edit\n// end of the rows of REG_TWO\n`;
    expect(withRows(withRows(beside, T), new Table('REG_TWO', { a: ['a'] }))).toContain('const REG_TWO_A: u32 = 0u;');
    expect(() => withRows('fn a() {}', T)).toThrow(/marks/);
    expect(() => withRows(text + text, T)).toThrow(/marks/);
  });
});
