import { expect, it } from 'vitest';
import { galaxyJobs } from '../../../../../src/engine/render/web/galaxy-work';
import { DEAR_MS, type JobSource } from '../../../../../src/engine/run/jobs/queue';
import { webTileJobs } from '../../../../../src/engine/simulate/web/work';
import { groundJobs } from '../../../../../src/kinds/land/planet/land/page/work';
import { planetPlan } from '../../../../../src/kinds/land/planet/requests';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';

const MADE_AGAIN: readonly string[] = [];

async function sources(): Promise<JobSource[]> {
  const opened = await Promise.all(plugs.map(({ jobs, ...plug }) => typeof jobs === 'function' ? jobs(universe => facesFor(plugs, universe)(plug)) : typeof jobs === 'object' ? jobs.open() : []));
  return [galaxyJobs, webTileJobs, { id: planetPlan.id, jobs: groundJobs }, ...opened.flat()];
}

it('keeps on disk whatever takes longer than 20 ms to make again; the list of what does not only shrinks', async () => {
  const again = (await sources()).flatMap(({ id, jobs = {} }) => Object.entries(jobs)
    .filter(([, plan]) => plan.estimateMs > DEAR_MS && !plan.keep).map(([job]) => `${id}/${job}`)).sort();
  expect(again, 'Give the job `keep`, or let its answer depend on its question alone so that it can be kept').toEqual([...MADE_AGAIN]);
});
