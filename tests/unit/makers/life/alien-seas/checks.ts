import { afterEach, expect, it } from 'vitest';
import { SEAS, type SeaLife, type SeaPlace, seaLife } from '../../../../../src/makers/life/alien-seas/core';
import old from './checks.reference.json';
import { readTold, sameLife } from './sea-told';

// source: cloud/alien-seas-2
const LOOSE: Readonly<Record<string, Parameters<typeof sameLife>[2]>> = { purple: { seats: 1e-3 }, skin: { waves: 0.02 }, 'skin-red': { waves: 0.02 } };
export function seasOf(part: 0 | 1 | 2 | 3): void {
  afterEach(() => new Promise<void>(r => { setTimeout(r); }));
  if (!part) it('has every sea and study of it', () => expect(Object.keys(old).sort()).toEqual([...SEAS].sort()));
  if (part === 3) it('a sea is the same after others', () => {
    const say = (l: SeaLife) => [l.meshes.map(m => m.nt), l.copies.map(c => c.m[3]! + 3 * c.m[7]! + 7 * c.m[11]!), l.meshes.reduce((a, m) => a + m.p.reduce((q, x) => q + x, 0), 0)], first = say(seaLife('hoops')); for (const other of ['stalks', 'brine', 'ice'] as const) seaLife(other); expect(say(seaLife('hoops'))).toEqual(first);
  }, 900_000);
  it.each(Object.entries(old).filter((_, i) => i % 4 === part))('what lives in %s is as the old program set it out', (name, was) => sameLife(seaLife(name as SeaPlace), readTold(was), LOOSE[name]), 600_000);
}
