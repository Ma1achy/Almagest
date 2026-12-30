import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../../src/core/result';
import { galaxyMatter } from '../../../../../../src/engine/render/volume/galaxies/matter';
import { interstellarJobs, matterKey, regionsKey, type GalaxyMatterAsk } from '../../../../../../src/engine/render/volume/scene/jobs';
import { Jobs } from '../../../../../../src/engine/run/jobs/queue';
import { catalogueGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/catalogue';
import { NONE } from '../../../../../../src/universe/common';
import { valueOf } from '../../../../names/value';

const ask: GalaxyMatterAsk = { seed: 1, how: NONE, address: '10/273/448/247/0', ticks: '0', revision: 0, side: 32, shadowed: false };

it('asks for another galaxy under every other seed, setting, place, date and size', () => {
  const others: Partial<GalaxyMatterAsk>[] = [{ seed: 2 }, { how: { ...NONE, gas: 0.5 } }, { how: { ...NONE, systems: { 'cosmos.matterShare': 0.4 } } }, { address: '10/24/-26/-27/0' }, { ticks: '9' }, { side: 64 }, { shadowed: true }];
  expect(new Set([ask, ...others.map(other => ({ ...ask, ...other }))].map(matterKey)).size).toBe(others.length + 1);
  expect(new Set([ask, ...others.slice(0, 5).map(other => ({ ...ask, ...other }))].map(regionsKey)).size).toBe(6);
});

it('makes the same matter from the same question, whatever was asked between', async () => {
  const made = async (address: string) => galaxyMatter(valueOf(await catalogueGalaxyLaws({ seed: 1, how: NONE }).of({ address, moment: 0n })).structure, 32, { shadowed: false });
  const first = await made(ask.address);
  await made('10/24/-26/-27/0');
  expect(await made(ask.address)).toEqual(first);
});

it('keeps matter on the shelf, and no refusal', async () => {
  const { keep } = interstellarJobs.jobs.matter, shelved: string[] = [];
  expect(keep).toMatch(/^galaxy-matter-\d+$/);
  const result = { good: succeeded([]), bad: failed({ kind: 'nothing-there', address: ask.address, what: 'galaxy' }) };
  for (const answer of [result.good, result.bad]) {
    const jobs = new Jobs({ size: 1, stop() {}, run: async () => { await new Promise(resolve => setTimeout(resolve, 30)); return { result: answer }; } },
      undefined, { take: async () => undefined, give: (key: string) => { shelved.push(key); } } as never);
    await jobs.request(interstellarJobs, 'matter', { ...ask }, 'screen');
  }
  expect(shelved).toHaveLength(1);
  expect(shelved[0]).toContain(keep);
});
