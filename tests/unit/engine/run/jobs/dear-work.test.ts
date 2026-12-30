import { expect, it, vi } from 'vitest';
import { galaxyJobs } from '../../../../../src/engine/render/web/galaxy-work';
import { DEPOSIT_WORDS, SOIL_NODES } from '../../../../../src/engine/render/matter/surface/soil';
import { DEAR_MS, Jobs, type JobSource } from '../../../../../src/engine/run/jobs/queue';
import { webTileJobs } from '../../../../../src/engine/simulate/web/work';
import { groundJobs } from '../../../../../src/kinds/land/planet/land/page/work';
import { planetPlan } from '../../../../../src/kinds/land/planet/requests';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';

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

it('takes retained ground, water, season, air, reef and web results without opening a worker', async () => {
  const plans = await sources();
  const saved = { rows: new Uint8Array([1]) };
  const run = vi.fn(async () => ({ rows: new Uint8Array([2]) }));
  const shelf = { take: vi.fn(async (_key: string) => saved), give: vi.fn() };
  const jobs = new Jobs({ size: 1, run, stop() {} }, undefined, shelf);
  const ground = { land: null, radiusM: 1 };
  const place = { universe: { seed: 11, how: NONE }, address: '10/263/248/270/0>0/0/0/0/24222>C5' };
  const underfoot = { ...place, cell: [0, 0, 0], cellM: 1 };
  const deposits = { ...place, tile: { face: 0, level: 2, i: 0, j: 1 }, radiusM: 800, stored: new Float32Array(DEPOSIT_WORDS * SOIL_NODES) };
  const cases = [
    ['planet', 'form', ground], ['planet', 'season', ground], ['planet-air', 'solve', ground],
    ['reef', 'grow', ground], ['web tiles', 'stands', ground],
    ['solid-contact', 'underfoot', { ...underfoot, ticks: '0' }],
    ['solid-contact', 'underfoot', { ...underfoot, ticks: '1' }],
    ['stuffs', 'deposits', { ...deposits, ticks: '0' }],
    ['stuffs', 'deposits', { ...deposits, ticks: '1' }],
  ] as const;
  try {
    for (const [id, job, question] of cases) {
      const plan = plans.find(source => source.id === id && source.jobs?.[job])!;
      const made = await jobs.request(plan, job, question, 'screen');
      expect(made, id + '/' + job).toBe(saved);
    }
    expect(shelf.take).toHaveBeenCalledTimes(cases.length);
    expect(new Set(shelf.take.mock.calls.map(([key]) => key)).size).toBe(cases.length);
    expect(run).not.toHaveBeenCalled();
  } finally {
    jobs.stop();
  }
});
