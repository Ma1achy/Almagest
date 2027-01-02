import { cloudJobs } from '../../../../src/kinds/land/weather/columns/jobs';
import { expect, it } from 'vitest';
import { plugs } from '../../../../src/session/plug/cards';
import { facesFor } from '../../../../src/session/plug/faces';
import clouds from '../../../../src/kinds/land/weather/plug';
import { LAYER } from '../../../../src/kinds/land/weather/sky/jobs';
import { giverOf } from '../../../../src/session/plug/jobs';

const universe = { seed: 1, how: {} } as Parameters<typeof facesFor>[1];

it('lets a worker find every job by the name it is asked for: the card that brings it is the one looked up', async () => {
  const lost: string[] = [];
  for (const plug of plugs) {
    if (!plug.jobs) continue;
    const take = () => facesFor(plugs, universe)(plug);
    const sources = typeof plug.jobs === 'function' ? await plug.jobs(take) : [...await plug.jobs.open('eager', take), ...await plug.jobs.open('rest', take)];
    for (const { id } of sources) if (giverOf(plugs, id) !== plug) lost.push(`${id} of ${plug.id} is looked for in ${giverOf(plugs, id)?.id ?? 'no card'}: name its plan after its card`);
  }
  expect(lost).toEqual([]);
}, 120000);

it('names on the card of clouds the work that one hand does ahead as its plan does', () => {
  expect(clouds.jobs.resting).toEqual(LAYER);
  const { brick } = cloudJobs.jobs;
  expect([brick.alone(), brick.sector()], 'near clouds are laid by the hand that holds the noise').toEqual([LAYER.alone, LAYER.sector]);
});
