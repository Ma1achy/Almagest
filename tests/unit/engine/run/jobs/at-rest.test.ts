import { expect, it } from 'vitest';
import { Jobs, type Slice } from '../../../../../src/engine/run/jobs/queue';
import { preparation } from '../../../../../src/kinds/land/planet/living/prepare';

it('waits for requested work on every hand and yields again at the next slice', async () => {
  const events: string[] = [];
  const finish: (() => void)[] = [];
  let pause!: (slice: Slice) => void;
  const jobs = new Jobs({ size: 3, stop() {}, run: (_, name, data, _ms, _alone, _sector, _move, paused) =>
    new Promise(resolve => {
      events.push(name);
      if (name === preparation.job) pause = paused!;
      finish.push(() => resolve({ data }));
    }) });
  const plan = { id: 'test', jobs: { requested: { estimateMs: 20 }, [preparation.job]: preparation.plan } };
  const first = jobs.request(plan, 'requested', 1, 'screen');
  const idle = jobs.request(plan, preparation.job, {}, 'perhaps');
  expect(events).toEqual(['requested']);
  finish[0]!();
  await first;
  expect(events).toEqual(['requested', preparation.job]);
  const second = jobs.request(plan, 'requested', 2, 'screen');
  pause({ ready: () => true, resume: () => events.push('resume'), drop: () => events.push('drop') });
  expect(events).toEqual(['requested', preparation.job, 'requested']);
  finish[2]!();
  await second;
  expect(events.at(-1)).toBe('resume');
  finish[1]!();
  await idle;
  expect(jobs.active).toBe(0);
  expect(await jobs.kept(plan, preparation.job, {})).toBeUndefined();
  jobs.stop();
});

it('waits between two requests of an arrival, and goes on once a picture lacks nothing', async () => {
  const events: string[] = [], finish: (() => void)[] = [];
  const jobs = new Jobs({ size: 3, stop() {}, run: (_, name) => new Promise(resolve => { events.push(name); finish.push(() => { resolve({}); }); }) });
  const plan = { id: 'test', jobs: { requested: { estimateMs: 20 }, [preparation.job]: preparation.plan } };
  jobs.pictureLacks(true);
  const first = jobs.request(plan, 'requested', 1, 'screen'), idle = jobs.request(plan, preparation.job, {}, 'perhaps');
  finish[0]!();
  await first;
  expect(events).toEqual(['requested']);
  jobs.pictureLacks(true);
  expect(events).toEqual(['requested']);
  jobs.pictureLacks(false);
  expect(events).toEqual(['requested', preparation.job]);
  finish[1]!();
  await idle;
  jobs.stop();
});

it('uses every spare hand but lets a waiting ground patch take the next one', async () => {
  const events: string[] = [], finish: (() => void)[] = [];
  const jobs = new Jobs({ size: 2, stop() {}, run: (_, name) => new Promise(resolve => { events.push(name); finish.push(() => { resolve({}); }); }) });
  const ground = { id: 'rock', ground: true, jobs: { patch: { estimateMs: 50 } } };
  const sky = { id: 'air', jobs: { rows: { estimateMs: 500, afterGround: true as const, sliceMs: () => 8 } } };
  const band = (i: number) => jobs.request(sky, 'rows', i, 'screen', undefined, () => 1000);
  const first = band(0), second = band(1), third = band(2);
  const patch = jobs.request(ground, 'patch', {}, 'screen', undefined, () => 1);
  expect(events).toEqual(['rows', 'rows']);
  finish[0]!();
  await first;
  expect(events).toEqual(['rows', 'rows', 'patch']);
  finish[1]!();
  await second;
  expect(events).toEqual(['rows', 'rows', 'patch', 'rows']);
  finish[2]!();
  finish[3]!();
  await Promise.all([patch, third]);
  jobs.stop();
});
