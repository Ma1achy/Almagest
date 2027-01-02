import { expect, it } from 'vitest';
import { Jobs } from '../../../../src/engine/run/jobs/queue';
import { planetPlan } from '../../../../src/kinds/land/planet/requests';
import { landJobs } from '../../../../src/session/deep-field/land-jobs';

it('gives the record of a land, and its widest pages, the next hands before tiles of the far web, however wrong those are', async () => {
  const sent: string[] = [], jobs = new Jobs({ size: 1, stop() {}, async run<T>(source: string, job: string, data: unknown) {
    sent.push(`${source}/${job}/${(data as { level?: number }).level ?? ''}`);
    return (job === 'land' ? { result: { ok: false } } : {}) as T;
  } });
  const web = { id: 'web', jobs: { tile: { estimateMs: 40 } } }, land = landJobs(() => { throw new Error('No hand makes it here'); }), body = { land: { seed: 1, gravity: 1.6, oldestGyr: 4 }, radiusM: 1_737_400, face: 0, i: 0, j: 0 };
  const held = jobs.request(web, 'tile', { level: 6 }, 'screen', undefined, () => 2.4e9);
  const later = [7, 8, 9].map(level => jobs.request(web, 'tile', { level }, 'screen', undefined, () => 2.4e9));
  const fine = jobs.request(planetPlan, 'patch', { ...body, level: 4 }, 'screen', undefined, () => 2), widest = jobs.request(planetPlan, 'patch', { ...body, level: 0 }, 'screen', undefined, () => 1483);
  const record = jobs.request({ id: land.id, jobs: land.jobs! }, 'land', { seed: 1, how: {}, address: 'a', ticks: '0' }, 'screen');
  await Promise.all([held, ...later, fine, widest, record]);
  expect(sent.slice(0, 3).sort()).toEqual(['deep-field/land/', 'planet/patch/0', 'web/tile/6']);
  expect(sent.at(-1)).toBe('planet/patch/4');
  jobs.stop();
});
