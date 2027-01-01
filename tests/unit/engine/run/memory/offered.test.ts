import { expect, it } from 'vitest';
import { jobKey, shelfName } from '../../../../../src/engine/run/jobs/queue';
import { overOffered, supplyOffered } from '../../../../../src/engine/run/memory/offered';
import offered from '../../../../../src/generated/offered.gen.json';
import { catalogueJobs } from '../../../../../src/session/workers/catalogue-plan';
import { NONE } from '../../../../../src/universe/common';

it('finds an offered star under the name that the queue asks the disk for', async () => {
  supplyOffered(async () => offered);
  const question = { seed: 1, how: NONE, address: '10/35/-9/-16/0>9/0/1/1/69', moment: 0n };
  const name = shelfName(catalogueJobs.id, catalogueJobs.jobs.star.keep, jobKey(catalogueJobs, 'star', { question }));
  const shelf = overOffered({ take: async () => undefined, give() {}, through: async (_: string, make: () => Promise<object>) => make() } as never);
  expect(await shelf?.take(name)).toMatchObject({ ok: true, value: { star: { in: [9, 0, 1, 1, 69] } } });
});
