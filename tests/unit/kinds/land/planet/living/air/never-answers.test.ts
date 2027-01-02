import { expect, it } from 'vitest';
import { Jobs, type Crew } from '../../../../../../../src/engine/run/jobs/queue';
import { airJobs } from '../../../../../../../src/kinds/land/planet/living/air/jobs';
import { planetPlan } from '../../../../../../../src/kinds/land/planet/requests';

const HANDS = 6, PAGES = 60, AIR_PX = 400;
const later = () => new Promise(done => { setTimeout(done, 0); });

it('leaves hands to the ground though the air is never answered, for it gives its hand back after each slice', async () => {
  let busy = 0, slices = 0;
  const crew: Crew = { size: 2 * HANDS, hands: HANDS, available: () => busy < HANDS, stop() {}, async run(source, _job, _data, _ms, _alone, _sector, _move, pause) {
    busy++;
    if (source === airJobs.id) return new Promise(() => {
      const slice = async () => { slices++; await later(); busy--; pause!({ ready: () => busy < HANDS, resume: () => { busy++; void slice(); }, drop() {} }); };
      void slice();
    });
    await later();
    busy--;
    return {};
  } };
  const jobs = new Jobs(crew), made: number[] = [], stop = new AbortController();
  const ask = (job: string, data: object, n: number) => jobs.request(airJobs, job, { seed: 1, address: 'a' + n, n, ...data }, 'screen', stop.signal, () => AIR_PX).catch(() => undefined);
  for (let n = 0; n < HANDS; n++) { void ask('keep', { profile: n, radiusRad: 1 }, n); void ask('phase', { sizes: n }, n); }
  for (let n = 0; n < PAGES; n++) void jobs.request(planetPlan, 'page', { face: 0, level: 9, i: n, j: 0, radiusM: 6e6, land: { seed: 1 } }, 'screen', stop.signal, () => 2).then(() => made.push(n), () => undefined);
  for (let n = 0; n < 4 * PAGES && made.length < PAGES; n++) await later();
  expect(slices, 'the air goes on').toBeGreaterThan(HANDS);
  expect(made).toHaveLength(PAGES);
  stop.abort();
  jobs.stop();
});
