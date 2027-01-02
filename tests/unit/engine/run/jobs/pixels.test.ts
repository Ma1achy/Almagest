import { expect, it } from 'vitest';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { later } from './turn';

const source = { id: 'pieces', jobs: { tile: { estimateMs: 40 }, patch: { estimateMs: 2 } } };

it.each(['tile', 'patch'])('keeps one hand free when %s requests on the way change no pixels', async job => {
  const starts: number[] = [], finish: (() => void)[] = [];
  const jobs = new Jobs({ size: 4, ahead: () => true, stop() {}, run: (_, __, n) => new Promise(resolve => {
    starts.push(Number(n));
    finish.push(() => resolve({}));
  }) });
  const batch = Array.from({ length: 6 }, (_, i) => jobs.request(source, job, i, 'going'));
  expect(starts).toEqual([0, 1, 2]);
  batch.push(jobs.request(source, 'tile', 6, 'screen', undefined, () => 8));
  expect(starts).toEqual([0, 1, 2, 6]);
  finish.shift()!();
  await later();
  expect(starts).toHaveLength(4);
  while (finish.length) { finish.shift()!(); await later(); }
  await Promise.all(batch);
  jobs.stop();
});

it.each(['tile', 'patch'])('puts a zero-pixel %s behind even a subpixel wish in the other queue', async job => {
  const starts: number[] = [], finish: (() => void)[] = [];
  const jobs = new Jobs({ size: 2, ahead: () => true, stop() {}, run: (_, __, n) => new Promise(resolve => {
    starts.push(Number(n));
    finish.push(() => resolve({}));
  }) });
  jobs.control('hidden');
  const unseen = jobs.request(source, job, 1, 'going');
  const seen = jobs.request(source, job === 'tile' ? 'patch' : 'tile', 2, 'sheet', undefined, () => .25);
  jobs.control('visible');
  expect(starts).toEqual([2]);
  while (finish.length) { finish.shift()!(); await later(); }
  await Promise.all([unseen, seen]);
  jobs.stop();
});

it('keeps room for a turn before the old view has released its visible tiles', async () => {
  const starts: number[] = [], finish: (() => void)[] = [];
  const jobs = new Jobs({ size: 4, stop() {}, run: (_, __, n) => new Promise(resolve => {
    starts.push(Number(n));
    finish.push(() => resolve({}));
  }) });
  const batch = Array.from({ length: 5 }, (_, i) => jobs.request(source, 'tile', i, 'going', undefined, () => 99));
  batch.push(jobs.request(source, 'tile', 5, 'screen', undefined, () => 415));
  expect(starts).toEqual([0, 1, 2, 5]);
  while (finish.length) { finish.shift()!(); await later(); }
  await Promise.all(batch);
  jobs.stop();
});

it('gives a sliced patch the spare hand even after a cold patch exceeded one slice', async () => {
  const { makerMs } = await import('../../../../../src/engine/run/jobs/measure');
  const sent: string[] = [], finish: (() => void)[] = [];
  const jobs = new Jobs({ size: 4, ahead: () => true, stop() {}, run: (_, job) => new Promise(resolve => {
    sent.push(job);
    finish.push(() => {
      const patch = {};
      makerMs.set(patch, 25);
      resolve(patch);
    });
  }) });
  const plan = { id: 'sliced', jobs: { patch: { estimateMs: 2, sliceMs: () => 10 } } };
  const cold = jobs.request(plan, 'patch', 0, 'screen');
  finish.shift()!();
  await cold;
  const batch = Array.from({ length: 3 }, (_, i) => jobs.request(source, 'tile', i, 'going', undefined, () => 12));
  batch.push(jobs.request(plan, 'patch', 1, 'screen', undefined, () => 11));
  expect(sent).toEqual(['patch', 'tile', 'tile', 'tile', 'patch']);
  while (finish.length) { finish.shift()!(); await later(); }
  await Promise.all(batch);
  jobs.stop();
});
