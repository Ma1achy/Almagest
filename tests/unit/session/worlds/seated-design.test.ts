import { expect, it } from 'vitest';
import type { Opened } from '../../../../src/engine/run/jobs/queue';
import { standingIn } from './standing-in';

it.each(['made-moon', 'made-station'])('opens the scene of %s in one hand, and keeps every address and asks for nothing twice when its galaxy is found', async name => {
  const { asked, hands, settle, seat, jobs } = standingIn(name);
  const places = await settle(), before = asked.length;
  await seat(3);
  const after = await settle();
  expect(before).toBeGreaterThan(0);
  expect(after).toEqual(places);
  expect(asked.slice(before)).toEqual([]);
  expect(new Set(asked).size).toBe(asked.length);
  const opened = hands.filter(mine => mine.some(({ data, made }) => (made as Opened | undefined)?.opened || (data as { line?: string }).line));
  expect(opened).toHaveLength(1);
  const cuts = new Map<string, number[]>();
  for (const { source, job, data } of hands.flat()) if (source === 'made-thing' && job.startsWith('cut')) {
    const { shape, from } = data as { shape: number; from: number }, piece = `${shape} ${from}`;
    cuts.set(piece, [...cuts.get(piece) ?? [], Number(job.slice(3))]);
  }
  expect(cuts.size).toBeGreaterThan(0);
  for (const [piece, [first, ...later]] of cuts) expect(Math.max(first!, ...later), `the first cut of ${piece} is its best`).toBe(first);
  expect(jobs.faults).toEqual([]);
  jobs.stop();
}, 120_000);
