import { afterEach, expect, it, vi } from 'vitest';
import type { WebOpening } from '../../../../src/engine/render/frame/choice';
import { WORLDS } from '../../../../src/makers/land/planet-sites/living/record';
import { questionKey, type StarNote } from '../../../../src/search/distance/notes';
import { HOME } from '../../../../src/universe/address/home';
import { NONE } from '../../../../src/universe/common';
import { valueOf } from '../../names/value';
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
  const worker = await frameWorker({ at: null, seed: ask.seed, start: 'barred' }, () => new Promise<never>(() => {}), undefined, 4,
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
  await vi.dynamicImportSettled();
  expect(jobs.map(job => job.name)).toContain('charter');
  for (const job of jobs) expect(job.note).toStrictEqual(star);
});

it('requests a missing star once before handing a district to the frame crew', { timeout: 60000 }, async () => {
  const universe = { seed: 1, how: NONE };
  vi.resetModules();
  const { FarStars } = await import('../../../../src/search/distance/far');
  const { keyOf, openCatalogue } = await import('../../../../src/universe/catalogue/index');
  const { nowIn } = await import('../../../../src/universe/time/now');
  const galaxy = keyOf(HOME), moment = 0n;
  const field = valueOf(new FarStars(openCatalogue({ seed: universe.seed }), universe.seed, NONE, nowIn(NONE, moment), moment).open(HOME));
  const star = valueOf(valueOf(field.branches()).clusters.find(cluster => cluster.kind === 'young-cluster')!.member(0)).place;
  const address = galaxy + '>' + star.join('/');
  const asked = { address: address + '>A1', moment: 8n };
  const district = { address: asked.address, universe, ticks: String(asked.moment) };
  const planet = WORLDS.wet, land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet };
  const job = { land, radiusM: 6000000, face: 0, level: 12, i: 0, j: 0, district };
  const notes = new Map<object, unknown>(), received: unknown[] = [], calls: string[] = [];
  const worker = await frameWorker({ at: null, seed: universe.seed, start: 'barred' }, async call => {
    calls.push(call.job);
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
