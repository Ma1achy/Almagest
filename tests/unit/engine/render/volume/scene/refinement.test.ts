import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { interstellarJobs } from '../../../../../../src/engine/render/volume/scene/jobs';
import { NONE } from '../../../../../../src/universe/common';
import { valueOf } from '../../../../names/value';

const ask = { seed: 1, how: NONE, address: '10/273/448/247/0', ticks: '0', revision: 0 };
const { matter, regions, nebulae, front, 'shell-gas': gas } = interstellarJobs.jobs;

it('keeps each galaxy’s laws on one worker across sizes and the census', () => {
  const owner = matter.alone(ask);
  expect(owner).toBeTruthy();
  for (const job of [regions, nebulae, front, gas]) expect(job.alone(ask)).toBe(owner);
  expect(matter.alone({ ...ask, address: '10/24/-26/-27/0' })).not.toBe(owner);
});

it('reuses the mixture, and makes the same rows whether matter or the census comes first', async () => {
  const field = async (side: number, from = ask) => valueOf((await matter.run({ ...from, side })).result)[0]!;
  const digest = (part: Awaited<ReturnType<typeof field>>) => createHash('sha256').update(part.rows).digest('hex');
  const coarse = await field(64), other = { ...ask, revision: 1 };
  for (const from of [ask, other]) expect(valueOf((await regions.run(from)).result).length).toBeGreaterThan(0);
  const fields = [coarse, await field(128), await field(512)];
  for (const part of fields) expect(part.mixture).toBe(coarse.mixture);
  expect(fields.map(digest)).toEqual([await field(64, other), await field(128, other), await field(512, other)].map(digest));
}, 120000);
