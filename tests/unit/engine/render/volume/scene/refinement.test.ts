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

it('reuses the mixture and keeps the original rows when matter precedes the census', async () => {
  const field = async (side: number) => valueOf((await matter.run({ ...ask, side })).result)[0]!;
  const coarse = await field(64);
  expect(valueOf((await regions.run(ask)).result).length).toBeGreaterThan(0);
  // source: seed 1 at tick zero before changing the order, regions then matter at 64, 128 and 512.
  const digests = [
    'f099928cb0acda9322877d34aa875fb2882f0e58755d890ee87e1ccb9aadc900',
    '3f55731ef857bdd8c4c1867bf0aaee1711ae951eebf128079603c90c4169c095',
    'd8f48eda9276d5cdbc9ed778abc0e80179f31cd8f9c75581f7c1a92d0a950c56',
  ];
  const fields = [coarse, await field(128), await field(512)];
  for (const part of fields) expect(part.mixture).toBe(coarse.mixture);
  expect(fields.map(part => createHash('sha256').update(part.rows).digest('hex'))).toEqual(digests);
}, 120000);
