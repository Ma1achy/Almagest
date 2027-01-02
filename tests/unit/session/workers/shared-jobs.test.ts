import { expect, it } from 'vitest';
import { shared, sharedJobs } from '../../../../src/session/workers/shared-jobs';
import { catalogueJobs } from '../../../../src/session/workers/catalogue-plan';

it('opens each work that all systems share under the name by which the queue asks for it', async () => {
  for (const [name, load] of Object.entries(shared)) expect((await load()).id).toBe(name);
  expect(Object.keys(shared)).toContain(catalogueJobs.id);
  const jobs = sharedJobs();
  expect(jobs('planet')).toBe(undefined);
  expect(jobs('web tiles')).toBe(jobs('web tiles'));
  expect((await jobs('web tiles')!).ok).toBe(true);
});
