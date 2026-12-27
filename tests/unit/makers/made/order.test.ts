/** A thing is its line and nothing else: one scene of every maker in the core, grown in two orders, comes out the same to the bit. In a file of its own, so that the first is grown in a fresh core. */
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { aboutScene, fumesOf, lampsOf, placesOf, pointsOf, runsOf, shapesOf, stuffOf, sunsOf, trianglesOf, turnsOf, worldsOf } from '../../../../src/makers/made/core';
import { PICTURES } from '../../../../src/makers/made/scenes';

const line = (n: string) => PICTURES.find(p => p[0] === n)![1];
const LINES = [line('coast'), line('water'), line('conch'), line('bead'), line('small-station'), `${line('crew-outside')} fine=3`];
const whole = (l: string) => {
  const h = createHash('sha256'), say = (x: unknown) => h.update(JSON.stringify(x, (_, v: unknown) => typeof v === 'bigint' ? String(v) : v));
  for (const f of [aboutScene, shapesOf, placesOf, stuffOf, turnsOf, sunsOf, lampsOf, pointsOf, worldsOf]) say(f(l)); for (const f of fumesOf(l)) h.update(f);
  // Near, and as from afar, where triangles are joined.
  for (const r of runsOf(l, 40000)) { const span = Math.hypot(...[0, 1, 2].map(i => r.high[i]! - r.low[i]!)); say(r); h.update(trianglesOf(l, r, 0)); h.update(trianglesOf(l, r, span / 160)); }
  return h.digest('hex');
};
it('grows each thing alike whatever was grown before it', () => {
  expect([...new Set(PICTURES.map(p => p[1].split(' ')[0]))].sort()).toEqual([...new Set(LINES.map(l => l.split(' ')[0]))].sort());
  const first = LINES.map(whole), back = [...LINES].reverse().map(whole).reverse(); expect(back).toEqual(first);
  expect(new Set(first).size).toBe(LINES.length);
}, 900_000);
