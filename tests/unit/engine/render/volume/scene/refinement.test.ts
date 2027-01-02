import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { interstellarJobs } from '../../../../../../src/engine/render/volume/scene/jobs';
import { NONE } from '../../../../../../src/universe/common';
import { valueOf } from '../../../../names/value';

const ask = { seed: 1, how: NONE, address: '10/273/448/247/0', ticks: '0', revision: 0 };
const { matter, regions, nebulae, 'shell-gas': gas, ...others } = interstellarJobs.jobs;

it('keeps the census of a galaxy on one worker and its matter on another, and lets any take a front', () => {
  const owner = regions.alone(ask), dusty = { ...ask, side: 64 };
  expect(owner).toBeTruthy();
  for (const job of [nebulae, gas]) expect(job.alone(ask)).toBe(owner);
  expect(matter.alone(dusty)).not.toBe(owner);
  expect(matter.alone({ ...dusty, side: 512 })).toBe(matter.alone(dusty));
  expect(matter.alone({ ...dusty, address: '10/24/-26/-27/0' })).not.toBe(matter.alone(dusty));
  expect(others.front).not.toHaveProperty('alone');
});

it('reuses the mixture, and makes the same rows whether matter or the census comes first', async () => {
  const field = async (side: number, from = ask) => valueOf((await matter.run({ ...from, side })).result)[0]!;
  const digest = (part: Awaited<ReturnType<typeof field>>) => createHash('sha256').update(part.rows).digest('hex');
  const census = async (from: typeof ask) => expect(valueOf((await regions.run({ ...from, leastShare: 0 })).result).length).toBeGreaterThan(0);
  const coarse = await field(64), other = { ...ask, revision: 1 };
  await census(ask);
  const fields = [coarse, await field(128), await field(256)];
  for (const part of fields) expect(part.mixture).toBe(coarse.mixture);
  // source: core/memory/ledger.ts, one hand has room for the census of one such galaxy and not of two
  await census(other);
  expect(fields.map(digest)).toEqual([await field(64, other), await field(128, other), await field(256, other)].map(digest));
}, 120000);
