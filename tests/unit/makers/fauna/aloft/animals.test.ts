import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { aloft } from '../../../../../src/makers/fauna/aloft/index';
import { KINDS } from '../../../../../src/makers/fauna/aloft/kinds';
import { pose, record, relative, skinNumbers } from '../../../../../src/makers/fauna/aloft/maker';
import old from './animals.reference.json';

const OLD = old as unknown as Record<string, [size: number, record: string, pose: string, puff: string, skins: string, length: number]>, print = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);
it('has every kind of the life of the air', () => { expect(new Set(Object.keys(OLD).map(k => k.split(' ')[0]))).toEqual(new Set(Object.keys(KINDS))); });
/** The body builder is asked in words; the words must be the old program's (cloud/cloud-life, maker.ts) to the letter, for three of each kind at three moments. */
it.each(Object.keys(KINDS))('writes the %s as the old maker did, and a body grows from it', kind => {
  for (const [key, was] of Object.entries(OLD).filter(([k]) => k.startsWith(`${kind} `))) {
    const [, seed, t] = key.split(' ').map(Number) as [number, number, number], r = relative(KINDS[kind]!, seed), p = pose(r, t, seed, [20, 0.3], seed ? 0.4 : 0, 1.2);
    expect([r.size, print(record(r)), print(p.pose), print(p.puff), print(JSON.stringify(Object.values(r.skins).map(s => skinNumbers(s, seed))))], key).toEqual(was.slice(0, 5));
  }
  expect(aloft({ kind }, 3).mesh[0]!.nt).toBeGreaterThan(500);
}, 300_000);
