import { expect, it } from 'vitest';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';

it('puts each piece that was looked for on disk in its turn without sorting all the others again', async () => {
  const pages = 1000, begun: number[] = [], source = { id: 'ground', jobs: { page: { estimateMs: 100, keep: 'page' } } };
  const jobs = new Jobs({ size: 1, available: () => begun.length < 1, stop() {}, run: (_, __, data) => { begun.push((data as { i: number }).i); return new Promise(() => undefined); } },
    undefined, { take: async () => { await Promise.resolve(); return undefined; }, give: async () => undefined });
  let read = 0;
  for (let i = 0; i < pages; i++) void jobs.request(source, 'page', { i }, 'screen', undefined, () => { read++; return 1 + i * 7919 % pages; }).catch(() => undefined);
  await new Promise(done => { setTimeout(done, 20); });
  expect(begun).toHaveLength(1);
  expect(read).toBeLessThan(200 * pages);
  jobs.stop();
});
