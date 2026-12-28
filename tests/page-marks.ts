import assert from 'node:assert/strict';
import { USUAL_UNIVERSE } from '../src/core/random/universe';
import { written, steps } from '../src/universe/time/clock';
import { HOME } from '../src/universe/address/home';
import { keyOf } from '../src/universe/rows';

export const address = keyOf(HOME);
export const visitQuery = new URLSearchParams({
  seed: String(USUAL_UNIVERSE), at: address, time: written(steps(1)), numbers: '0',
});

interface Space { space: number; frame: string }
interface Mark { row: number; point: { frame: number; high: number[] }; marks?: string[] }
interface BufferRead { count: number; rows: Mark[] }

export async function marksAt(ask: (words: string[]) => Promise<unknown>, at: string) {
  const spaces = await ask(['dump', 'spaces']) as Space[];
  const space = spaces.find(s => s.frame === at);
  assert.ok(space, 'Draw the addressed galaxy in its own frame');
  const read = (end: number) => ask(['buffer', 'read', 'Marks', '--rows', '0:' + end]) as Promise<BufferRead>;
  const { count } = await read(1);
  assert.ok(count > 0, 'Draw stars before comparing visits');
  const { rows } = await read(count);
  assert.equal(rows.length, count, 'Read every mark of the held picture');
  const here = rows.filter(m => m.point.frame === space.space);
  assert.ok(here.length, 'Include the stars of the addressed galaxy');
  return here.map(({ row, point, marks, ...rest }) => {
    assert.equal(marks, undefined, 'Fix the invalid mark in row ' + row);
    const { frame, ...position } = point;
    return { ...rest, point: position };
  });
}
