import { expect, it, vi } from 'vitest';
import { planetPlan } from '../../../../../../src/kinds/land/planet/requests';
import type { Slice } from '../../../../../../src/engine/run/jobs/queue';
import * as clouds from '../../../../../../src/makers/cosmos/galaxy/physics/gas/clouds';
import { failed, succeeded } from '../../../../../../src/core/result';
import { galaxyMatter, starSideOf } from '../../../../../../src/engine/render/volume/galaxies/matter';
import { interstellarJobs, matterKey, regionsKey, type GalaxyMatterAsk, type NebulaeAsk } from '../../../../../../src/engine/render/volume/scene/jobs';
import { Jobs } from '../../../../../../src/engine/run/jobs/queue';
import { catalogueGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/catalogue';
import { NONE } from '../../../../../../src/universe/common';
import { valueOf } from '../../../../names/value';

const ask: GalaxyMatterAsk & NebulaeAsk = { leastShare: 0, seed: 1, how: NONE, address: '10/273/448/247/0', ticks: '0', revision: 0, side: 32 };

it('asks for another galaxy under every other seed, setting, place, date and size', () => {
  const others: Partial<GalaxyMatterAsk>[] = [{ seed: 2 }, { how: { ...NONE, gas: 0.5 } }, { how: { ...NONE, systems: { 'cosmos.matterShare': 0.4 } } }, { address: '10/24/-26/-27/0' }, { ticks: '9' }, { side: 64 }];
  expect(new Set([ask, ...others.map(other => ({ ...ask, ...other }))].map(matterKey)).size).toBe(others.length + 1);
  expect(new Set([ask, ...others.slice(0, 5).map(other => ({ ...ask, ...other }))].map(regionsKey)).size).toBe(6);
});

it('makes the same matter from the same question, whatever was asked between', async () => {
  const made = async (address: string) => galaxyMatter(valueOf(await catalogueGalaxyLaws({ seed: 1, how: NONE }).of({ address, moment: 0n })).structure, 32);
  const first = await made(ask.address);
  await made('10/24/-26/-27/0');
  expect(await made(ask.address)).toEqual(first);
});

it('makes the same bytes of a galaxy from bands of its older stars as in one piece', async () => {
  const { matter, 'older-stars': older } = interstellarJobs.jobs, rows = starSideOf(ask.side) / 4;
  const whole = valueOf((await matter.run({ ...ask })).result);
  const bands = await Promise.all([0, 1, 2, 3].map(async i => valueOf((await older.run({ ...ask, from: i * rows, to: (i + 1) * rows })).result)));
  expect(new Set(bands.map(band => band[0]!.length))).toEqual(new Set([2 * rows * 4 * rows]));
  const joined = valueOf((await matter.run({ ...ask, older: bands })).result);
  expect(joined).toEqual(whole);
  const other = bands.map(band => band.map(part => part.map(light => 2 * light)));
  expect(valueOf((await matter.run({ ...ask, older: other })).result)[0]!.rows).not.toEqual(whole[0]!.rows);
  expect(matterKey({ ...ask, older: bands })).toBe(matterKey(ask));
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

it('rests while it lists the nebulae of a galaxy, and lists the same', async () => {
  const { side, ...small } = { ...ask, address: '10/24/-26/-27/0' }, sites = vi.spyOn(clouds, 'molecularSite');
  const work = interstellarJobs.jobs.regions.steps(small);
  let rests = 0, most = 0, before = 0, step = await work.next();
  for (; !step.done; step = await work.next()) { rests++; most = Math.max(most, sites.mock.calls.length - before); before = sites.mock.calls.length; }
  const drawn = sites.mock.calls.length;
  sites.mockRestore();
  expect(drawn).toBeGreaterThan(4096);
  expect(most).toBeLessThanOrEqual(64);
  expect(rests).toBeGreaterThan(drawn / 64);
  expect(valueOf(step.value.result).length).toBeGreaterThan(0);
  expect((await interstellarJobs.jobs.regions.run({ ...small, revision: 1 })).result).toEqual(step.value.result);
});

it('rests while it makes the matter of a galaxy, and makes the same', async () => {
  const work = interstellarJobs.jobs.matter.steps(ask);
  let rests = 0, step = await work.next();
  for (; !step.done; step = await work.next()) rests++;
  expect(rests).toBeGreaterThan(4 * ask.side);
  expect(await interstellarJobs.jobs.matter.run({ ...ask, revision: 1 })).toEqual(step.value);
});

it('gives the hand to the ground when the list of nebulae rests', async () => {
  const order: string[] = [];
  let rest: ((slice: Slice) => void) | undefined, listed: ((made: object) => void) | undefined;
  const jobs = new Jobs({ size: 1, stop() {}, run: (_source, job, _data, _ms, _alone, _sector, _move, pause) => {
    order.push(job);
    if (job !== 'regions') return Promise.resolve({ page: {} });
    rest = pause;
    return new Promise(made => { listed = made; });
  } });
  const list = jobs.request(interstellarJobs, 'regions', ask, 'screen');
  const ground = jobs.request(planetPlan, 'relief', { land: { seed: 1 }, radiusM: 1, face: 0, level: 3, i: 0, j: 0, side: 16, relief: true }, 'screen', undefined, () => 4);
  expect(order).toEqual(['regions']);
  rest!({ ready: () => true, drop() {}, resume() { order.push('regions again'); listed!({ result: succeeded([]) }); } });
  await ground;
  await list;
  expect(order).toEqual(['regions', 'relief', 'regions again']);
});
