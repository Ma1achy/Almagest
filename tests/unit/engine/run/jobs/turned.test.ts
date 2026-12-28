import { expect, it } from 'vitest';
import { Jobs, type JobSource } from '../../../../../src/engine/run/jobs/queue';

it('does next what has become the most urgent since it was asked for, once it hears that the eye has turned', async () => {
  const done: string[] = [], held: (() => void)[] = [];
  const jobs = new Jobs({ size: 1, stop() {}, run: (_s, _j, data) => new Promise(yes => { held.push(() => { done.push(data as string); yes({}); }); }) });
  const source = { id: 'tiles', jobs: { tile: { estimateMs: 40, key: (name: string) => name, run: () => ({}) } } } satisfies JobSource;
  const px: Record<string, number> = { first: 1, near: 3, turnedTo: 2 };
  const all = Object.keys(px).map(name => jobs.request(source, 'tile', name, 'going', undefined, () => px[name]!));
  px.turnedTo = 10;
  jobs.turned();
  while (done.length < 3) { held.shift()?.(); await new Promise(next => setTimeout(next, 0)); }
  await Promise.all(all);
  expect(done).toEqual(['first', 'turnedTo', 'near']);
  jobs.stop();
});
