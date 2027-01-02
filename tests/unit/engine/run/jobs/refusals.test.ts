import { expect, it } from 'vitest';
import { Jobs, type Crew, type JobSource } from '../../../../../src/engine/run/jobs/queue';
import { failed, succeeded } from '../../../../../src/core/result';

const source: JobSource = { id: 'stuffs', jobs: { deposits: { estimateMs: 1, run: () => ({}) } } };

it('keeps why an asked job was refused, thrown or answered, until the same work is answered', async () => {
  const answers: (() => Promise<object>)[] = [
    () => Promise.reject(Error("No job 'deposits' of 'stuffs'")),
    async () => failed({ kind: 'not-loaded', face: 'climate', why: 'gone' }),
    async () => failed({ kind: 'halo', message: 'The stored halo is gone' }),
    async () => succeeded(1),
  ];
  const crew: Crew = { size: 1, run: () => answers.shift()!(), stop() {} };
  const jobs = new Jobs(crew, () => {}), ask = () => jobs.request(source, 'deposits', { tile: 1 }, 'screen').catch(() => undefined);
  await ask();
  expect(jobs.refusals.list).toMatchObject([{ maker: 'stuffs/deposits', kind: 'failed', why: "Error: No job 'deposits' of 'stuffs'", times: 1 }]);
  await ask();
  expect(jobs.refusals.list).toMatchObject([{ kind: 'not-loaded', why: 'climate did not load: gone', times: 2 }]);
  expect(await ask()).toEqual(failed({ kind: 'halo', message: 'The stored halo is gone' }));
  expect(jobs.refusals.list).toMatchObject([{ kind: 'halo', why: 'The stored halo is gone', times: 3 }]);
  await ask();
  expect(jobs.refusals.list).toEqual([]);
});
