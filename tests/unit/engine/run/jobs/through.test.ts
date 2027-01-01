import { expect, it } from 'vitest';
import { slices } from '../../../../../src/engine/run/memory/slices';
import type { JobSource } from '../../../../../src/engine/run/jobs/queue';

const spin = (ms: number) => { for (const until = performance.now() + ms; performance.now() < until;); };

function hand(heard: string[]) {
  const world: JobSource = { id: 'world', jobs: {
    globe: { estimateMs: 100, sliceMs: () => 5, run: () => ({}), *steps() { for (let n = 0; n < 12; n++) { spin(3); heard.push('globe'); yield; } return { whole: true }; } },
    short: { estimateMs: 1, run: () => { heard.push('short'); return {}; } },
  } };
  return slices([world]);
}

it('goes on by itself with a piece that opens the way, and lets short work in between its steps', async () => {
  const heard: string[] = [], run = hand(heard);
  const globe = run({ id: 1, source: 'world', job: 'globe', data: {}, through: true });
  const short = await run({ id: 2, source: 'world', job: 'short', data: {} });
  expect(short?.reply).toMatchObject({ id: 2, made: {} });
  expect(heard.length).toBeLessThan(12);
  expect((await globe)?.reply).toMatchObject({ id: 1, made: { whole: true } });
  expect(heard.filter(one => one === 'globe')).toHaveLength(12);
});

it('ends such a piece at its next step when nobody needs it any more', async () => {
  const heard: string[] = [], run = hand(heard), globe = run({ id: 1, source: 'world', job: 'globe', data: {}, through: true });
  await new Promise(done => { setTimeout(done, 8); });
  await run({ id: 1, step: 'drop' });
  expect((await globe)?.reply).toEqual({ id: 1, error: 'Work cancelled' });
  expect(heard.length).toBeLessThan(12);
});
