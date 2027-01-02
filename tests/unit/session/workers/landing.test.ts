import { afterEach, expect, it, vi } from 'vitest';
import type { WebOpening } from '../../../../src/engine/render/frame/choice';
import { WORLDS } from '../../../../src/makers/land/planet-sites/living/record';
import { questionKey, type StarNote } from '../../../../src/search/distance/notes';
import { NONE } from '../../../../src/universe/common';
import { frameWorker } from './worker';

afterEach(async () => {
  (await import('../../../../src/engine/run/jobs')).stopWork();
  vi.unstubAllGlobals();
});

it('keeps the landing note while the ground makers load and replays it before the first ground job', async () => {
  const ask = { seed: 1, how: NONE, address: '10/35/-9/-16/0>12/-4/-6/-1/16384', moment: 0n };
  // source: original seed 1 catalogue at tick zero.
  const star: StarNote = { key: questionKey(ask), reading: {
    unitPc: 11454.761580468983, star: {
      seed: 8833660340990340, in: [12, -4, -6, -1, 16384],
      at: [-0.00143844700023692, -0.0022702792143718398, -0.0002826894276950043],
      atPc: [-16.477067433854728, -26.005507121723856, -3.2381399955654993],
      massSun: 0.07514040849804161, age: 5.1861452046340455, light: 0.07903375773045872, metals: 0.42202597858144486,
    },
  } };
  const notes = new Map<object, unknown>(), jobs: { name: string; note: unknown }[] = [];
  const worker = await frameWorker({ at: null, seed: ask.seed, start: 'barred' }, call => call.job === 'load' || call.job === 'sky-layer' ? undefined : new Promise<never>(() => {}), undefined, 4,
    (hand, message) => {
      if ('topic' in message && message.topic === 'catalogue star') notes.set(hand, message.value);
      if ('job' in message) jobs.push({ name: message.job, note: notes.get(hand) });
    });
  await worker.next((m): m is { webOpened: WebOpening } => 'webOpened' in m);
  const { starNote } = await import('../../../../src/search/distance/notes');
  const planet = WORLDS.wet, land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet };
  const asked = { address: ask.address + '>A1', moment: 1n };
  expect(starNote(ask)).toBeUndefined();
  worker.postMessage({ landing: { star, land, frame: asked.address, radiusM: 6000000, asked } });
  expect(starNote(ask)).toStrictEqual(star);
  await vi.waitFor(() => { expect(jobs.map(job => job.name)).toContain('charter'); }, 20_000);
  for (const job of jobs.filter(({ name }) => name !== 'load' && name !== 'sky-layer')) expect(job.note).toStrictEqual(star);
});

it('requests a missing star once before handing a district to the frame crew', { timeout: 60000 }, async () => {
  const universe = { seed: 1, how: NONE };
  // source: tests/unit/session/galaxy/region.test.ts reads this member of a young cluster at tick zero
  const star = [1, 9, 0, 0, 2147483650], address = '10/273/448/247/0>' + star.join('/');
  const asked = { address: address + '>A1', moment: 8n };
  const district = { address: asked.address, universe, ticks: String(asked.moment) };
  const planet = WORLDS.wet, land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet };
  const job = { land, radiusM: 6000000, face: 0, level: 12, i: 0, j: 0, district };
  const notes = new Map<object, unknown>(), received: unknown[] = [], calls: string[] = [];
  const worker = await frameWorker({ at: null, seed: universe.seed, start: 'barred' }, async call => {
    // source: session/workers/stars.ts rootAhead, hands at rest make the root of the galaxy that one is in, which is another than that of the star
    if (call.job !== 'made' || (call.data as { address?: string }).address === '10/273/448/247/0') calls.push(call.job);
    if (call.job === 'district') return { id: call.id, made: { ok: true, value: { page: {}, ms: 0 } } };
  }, undefined, 4, (hand, message) => {
    if ('topic' in message && message.topic === 'catalogue star') notes.set(hand, message.value);
    if ('job' in message && message.job === 'district') received.push(notes.get(hand));
  });
  await worker.next((m): m is { webOpened: WebOpening } => 'webOpened' in m);
  const { withGroundStar } = await import('../../../../src/session/ages/ground');
  const { drawnMaker } = await import('../../../../src/kinds/land/planet/land/page/maker');
  const { SIDE } = await import('../../../../src/kinds/land/planet/land/ground/under');
  const maker = withGroundStar({ universe, asked }, drawnMaker(SIDE));
  const take = (i: number) => new Promise<void>((resolve, reject) => {
    maker.ask({ ...job, i }, () => resolve(), reject);
  });
  try {
    const cancelled = vi.fn();
    const drop = maker.ask({ ...job, i: 2 }, cancelled, cancelled);
    drop?.();
    await Promise.all([take(0), take(1)]);
    expect(calls.filter(job => job === 'star')).toHaveLength(1);
    expect(calls).not.toContain('made');
    expect(received).toHaveLength(2);
    for (const note of received) expect(note).toMatchObject({
      key: questionKey({ ...universe, address, moment: 0n }), reading: { star: { in: star } },
    });
    expect(cancelled).not.toHaveBeenCalled();
  } finally { maker.stop(); }
});

it('asks for the land of a goal as soon as the goal is known, and no second time when its landing is asked for', async () => {
  const jobs: string[] = [], worker = await frameWorker({ at: null, seed: 1, start: 'barred' }, call => call.job === 'load' || call.job === 'sky-layer' ? undefined : new Promise<never>(() => {}), undefined, 4,
    (_, message) => { if ('job' in message) jobs.push(message.job); });
  await worker.next((m): m is { webOpened: WebOpening } => 'webOpened' in m);
  const asked = { address: '10/35/-9/-16/0>12/-4/-6/-1/16384>A1', moment: 1n };
  worker.postMessage({ landAhead: { asked } });
  await vi.waitFor(() => { expect(jobs).toContain('land'); }, 20_000);
  worker.postMessage({ landing: { frame: asked.address, radiusM: 6000000, asked } });
  await new Promise(done => setTimeout(done, 200));
  expect(jobs.filter(job => job === 'land')).toHaveLength(1);
});
