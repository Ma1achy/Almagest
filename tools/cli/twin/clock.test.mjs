import { expect, it } from 'vitest';
import { laneClock } from './clock.mjs';

const burn = ms => { const until = process.cpuUsage().user + 1000 * ms; while (process.cpuUsage().user < until); };

it('runs two threads beside each other and one thread after itself', async () => {
  const clock = laneClock();
  clock.add('a', () => burn(40), { what: 'first' });
  clock.add('a', () => burn(40), { what: 'second' });
  clock.add('b', () => burn(40), { what: 'beside' });
  while (await clock.step());
  const by = Object.fromEntries(clock.done.map(piece => [piece.what, piece]));
  expect(by.beside.startMs).toBe(0);
  expect(by.second.startMs).toBeGreaterThanOrEqual(by.first.ms);
  expect(by.second.waitedMs).toBe(by.second.startMs);
});

it('lets a piece that waits for its own thread go on, and holds what others ask of that thread', async () => {
  const clock = laneClock(), heard = [];
  let answered = false;
  clock.add('a', () => { clock.add('a', () => { answered = true; heard.push('own'); }, { afterMs: 50 }); }, { over: () => answered });
  clock.add('b', () => { heard.push('beside'); });
  while (await clock.step());
  expect(heard).toEqual(['own', 'beside']);
  expect(clock.done[0].startMs).toBe(0);
  expect(clock.done[0].ms + clock.done[0].restMs).toBeGreaterThanOrEqual(50);
  expect(clock.done[0].ms).toBeLessThan(50);
});
