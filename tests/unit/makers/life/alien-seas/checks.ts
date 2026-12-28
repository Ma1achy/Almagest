import { expect, it } from 'vitest';
import { SEAS, type SeaLife, type SeaPlace, seaLife } from '../../../../../src/makers/life/alien-seas/core';
import old from './checks.reference.json';
import { readTold, sameLife } from './sea-told';

// source: cloud/alien-seas-2
const LOOSE: Readonly<Record<string, Parameters<typeof sameLife>[2]>> = { purple: { seats: 1e-3 }, skin: { waves: 0.02 }, 'skin-red': { waves: 0.02 } };
export function seasOf(...places: SeaPlace[]): void {
  if (places.includes('shallows')) it('has every sea and study of it', () => expect(Object.keys(old).sort()).toEqual([...SEAS].sort()));
  let hoops: SeaLife | undefined;
  const firstHoops = () => hoops ??= seaLife('hoops');
  if (places.includes('hoops')) it('a sea is the same after others', () => {
    const say = (l: SeaLife) => [l.meshes.map(m => m.nt), l.copies.map(c => c.m[3]! + 3 * c.m[7]! + 7 * c.m[11]!), l.meshes.reduce((a, m) => a + m.p.reduce((q, x) => q + x, 0), 0)], first = say(firstHoops()); for (const other of ['stalks', 'brine', 'ice'] as const) seaLife(other); expect(say(seaLife('hoops'))).toEqual(first);
  }, 900_000);
  it.each(places.map(name => [name, old[name]] as const))('what lives in %s is as the old program set it out', (name, was) => sameLife(name === 'hoops' ? firstHoops() : seaLife(name), readTold(was), LOOSE[name]), 600_000);
}
