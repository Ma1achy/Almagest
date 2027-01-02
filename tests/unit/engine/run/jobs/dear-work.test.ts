import { expect, it, vi } from 'vitest';
import { galaxyJobs } from '../../../../../src/engine/render/web/galaxy-work';
import { DEPOSIT_WORDS, SOIL_NODES } from '../../../../../src/engine/render/matter/surface/soil';
import { DEAR_MS, jobKey, Jobs, type JobSource } from '../../../../../src/engine/run/jobs/queue';
import { webTileJobs } from '../../../../../src/engine/simulate/web/work';
import { groundJobs } from '../../../../../src/kinds/land/planet/land/page/work';
import { planetPlan } from '../../../../../src/kinds/land/planet/requests';
import { WEB } from '../../../../../src/kinds/cosmos/primordial/ask';
import { clusterJobs } from '../../../../../src/kinds/cosmos/primordial/web/clusters';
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
    .filter(([, plan]) => plan.estimateMs > DEAR_MS && !plan.keep && !plan.readies && !plan.passes && !(plan.into && jobs[plan.into]?.keep)).map(([job]) => `${id}/${job}`)).sort();
  expect(again, 'Give the job `keep`, or let its answer depend on its question alone so that it can be kept').toEqual([...MADE_AGAIN]);
});

// source: ESTIMATE, a disk that takes two kilobytes for each second that passes is full of moments that nobody asks for again: 7 MB an hour for one animal
const LONGEST_S = 3600, LEAST_BYTES_PER_S = 2000;
const universe = { seed: 11, how: NONE }, living = { universe, changes: 'as made', tile: '10/263/248/270/0>0/0/0/0/24222>C5>ground 0/13/1/1' };
const PASSING: Readonly<Record<string, readonly [now: object, later: object]>> = {
  'body-motion/herd': [{ ...living, block: '1' }, { ...living, block: '2' }],
  'body-motion/steps': [{ ...living, address: 'a', from: '0', errorM: 1 }, { ...living, address: 'a', from: '4', errorM: 1 }],
};

it('lists every answer that passes with its moment and is not kept: short, large, and asked for by its moment and the changes of its world', async () => {
  const passing = (await sources()).flatMap(source => Object.entries(source.jobs ?? {}).flatMap(([job, { passes }]) => passes ? [{ name: `${source.id}/${job}`, source, job, passes }] : []));
  expect(passing.map(({ name }) => name).sort()).toEqual(Object.keys(PASSING).sort());
  for (const { name, source, job, passes: { why, holdsS, leastBytes } } of passing) {
    const [now, later] = PASSING[name]!;
    expect(why.length, name).toBeGreaterThan(20);
    expect(holdsS, name).toBeLessThan(LONGEST_S);
    expect(leastBytes / holdsS, name).toBeGreaterThan(LEAST_BYTES_PER_S);
    expect(jobKey(source, job, later), name).not.toBe(jobKey(source, job, now));
    expect(jobKey(source, job, { ...now, changes: 'one taken' }), name).not.toBe(jobKey(source, job, now));
  }
});

it('takes retained ground, water, air, reef and web results without opening a worker', async () => {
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
    ['planet', 'form', ground], ['planet-air', 'keep', { profile: new Float32Array([1, 2]), radiusRad: 0.005 }],
    ['reef', 'grow', ground], ['web tiles', 'stands', ground],
    ['solid-contact', 'underfoot', { ...underfoot, ticks: '0' }],
    ['solid-contact', 'underfoot', { ...underfoot, ticks: '1' }],
    ['surface', 'deposits', { ...deposits, ticks: '0' }],
    ['surface', 'deposits', { ...deposits, ticks: '1' }],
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

it('uses the same retained primordial jobs on both sides of the worker and keys nebulae by their full question', async () => {
  const plans = await sources();
  const saved = { rows: new Uint8Array([1]) };
  const run = vi.fn(async () => ({ rows: new Uint8Array([2]) }));
  const shelf = { take: vi.fn(async (_key: string) => saved), give: vi.fn() };
  const jobs = new Jobs({ size: 1, run, stop() {} }, undefined, shelf);
  const light = plans.find(source => source.id === 'light-picture')!;
  const place = { seed: 1, how: NONE, ticks: '0', address: '10/273/448/247/0', revision: 0 };
  const front = { ...place, nebula: 'cloud', side: 64 };
  const shell = { ...place, atPc: [0, 0, 0], radiusPc: 1 };
  const region = { ...place, cornerMpc: [0, 0, 0], wideMpc: 16, redshift: 0 };
  const cases = [
    [WEB, 'people', { seed: 1, z: 0, at: [0, 0, 0], radius: 16 }],
    [WEB, 'lit', { seed: 1, name: 'bubble' }],
    [WEB, 'young', { name: 'home' }],
    [WEB, 'dark', { seed: 1 }],
    [clusterJobs, 'region', region],
    [clusterJobs, 'mean', 1],
    [light, 'front', front],
    [light, 'front', { ...front, address: '10/273/448/247/1' }],
    [light, 'shell-gas', shell],
    [light, 'shell-gas', { ...shell, how: { ...NONE, imagined: 1 } }],
    [light, 'filled', { seed: 1, n: 96, m: 40 }],
    [light, 'filled', { seed: 1, n: 96, m: 60 }],
    [light, 'stir', {}],
  ] as const;
  try {
    for (const [source, job, question] of cases) {
      const worker = plans.find(plan => plan.id === source.id)!;
      const local = (source.jobs as JobSource['jobs'])?.[job];
      expect(local?.keep).toMatch(/-\d+$/);
      expect(worker.jobs?.[job]?.keep).toBe(local?.keep);
      expect(await jobs.request(source, job, question, 'screen')).toBe(saved);
    }
    expect(shelf.take).toHaveBeenCalledTimes(cases.length);
    expect(new Set(shelf.take.mock.calls.map(([key]) => key)).size).toBe(cases.length);
    expect(run).not.toHaveBeenCalled();
  } finally {
    jobs.stop();
  }
});
