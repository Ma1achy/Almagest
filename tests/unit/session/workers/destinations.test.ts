import { expect, it, vi } from 'vitest';
import { openAddress } from '../../../../src/session/workers/address';
import { firstGalaxy } from '../../../../src/session/galaxy/start';
import { webRoute } from '../../../../src/session/flight/web';
import { failed } from '../../../../src/core/result';
import { openCatalogue } from '../../../../src/universe/catalogue';
import { TODAY } from '../../../../src/universe/time/now';
import { firstSky, unpackSky } from '../../../../src/universe/sky/opening';

it('refuses an invalid seed and cells outside the catalogue before opening a frame', async () => {
  expect(await openAddress({ seed: 0, at: null })).toMatchObject({ ok: false, error: { kind: 'seed' } });
  for (const at of ['bad', '9/2147483648/0/0/0']) {
    expect(await openAddress({ seed: 1, at })).toMatchObject({ ok: false, error: { kind: 'address', at } });
  }
});

it('distinguishes no match from a lost catalogue and a missing route', async () => {
  const sky = openCatalogue();
  vi.spyOn(sky, 'search').mockReturnValue([]);
  expect(await sky.pick({})).toMatchObject({ ok: false, error: { kind: 'no match' } });
  expect(webRoute(sky)).toMatchObject({ ok: false, error: { kind: 'cluster' } });
  const lost = vi.fn(async () => { throw Error('worker stopped'); });
  const now = { ...TODAY };
  expect(await firstGalaxy('spiral', now, lost, () => false)).toMatchObject({ ok: false, error: { kind: 'catalogue' } });
  expect(lost).toHaveBeenCalledOnce();
  const none = vi.fn(async () => failed({ kind: 'no match', wish: {}, message: 'none' }));
  expect(await firstGalaxy('spiral', now, none, () => false)).toMatchObject({ ok: false, error: { kind: 'no match' } });
  expect(none).toHaveBeenCalledTimes(3);
});

it('keeps live tiles unchanged when the last saved tile is damaged', () => {
  const sky = openCatalogue({ seed: 1 });
  sky.hosts(9, [1, 1, 1]);
  sky.hosts(9, [2, 2, 2]);
  const bytes = sky.save();
  expect(openCatalogue({ seed: 2 }).load(bytes)).toMatchObject({ ok: false, error: { kind: 'universe' } });
  const copy = openCatalogue({ seed: 1 });
  for (const broken of [bytes.slice(0, 1), bytes.slice(0, -1)]) {
    expect(copy.load(broken)).toMatchObject({ ok: false, error: { kind: 'format' } });
    expect(copy.tiles.size).toBe(0);
  }
  expect(copy.load(bytes).ok).toBe(true);
  expect(copy.tiles.size).toBe(2);
});

it('explains missing downloads and damaged first sky headers', async () => {
  expect(unpackSky(new Uint8Array(1))).toMatchObject({ ok: false, error: { kind: 'header' } });
  expect(unpackSky(new Uint8Array([1, 0, 0, 0, 123]))).toMatchObject({ ok: false, error: { kind: 'header' } });
  try {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({ ok: false, status: 404 }));
    expect(await firstSky()).toMatchObject({ ok: false, error: { kind: 'download' } });
    expect(await firstSky()).toMatchObject({ ok: false, error: { kind: 'response', status: 404 } });
  } finally { vi.unstubAllGlobals(); }
});

it('picks the requested starting place even for the usual seed', async () => {
  const usual = await openAddress({ seed: 1, at: null });
  const barred = await openAddress({ seed: 1, at: null, start: 'barred' });
  expect(usual.ok && barred.ok).toBe(true);
  if (usual.ok && barred.ok) expect(barred.value.opened.address).not.toBe(usual.value.opened.address);
});

it('checks the remembered opening address before reuse and searches when its record is missing', async () => {
  const { initialGalaxy } = await import('../../../../src/session/workers/start-work');
  const { openingAt } = await import('../../../../src/session/workers/address');
  const { catalogueWork } = await import('../../../../src/session/workers/catalogue-work');
  const { Jobs } = await import('../../../../src/engine/run/jobs/queue');
  const { HOME } = await import('../../../../src/universe/address/home');
  const { keyOf } = await import('../../../../src/universe/rows');
  const { succeeded } = await import('../../../../src/core/result');
  const stored = { address: keyOf(HOME) }, catalogue = { seed: 1 };
  const visit = openingAt({ at: null, ...catalogue });
  expect(visit.ok).toBe(true);
  if (!visit.ok) return;
  const options = { ...visit.value, address: undefined };
  const run = vi.fn(async (_source: string, job: string, data: unknown) => {
    if (job === 'pick') return succeeded(HOME);
    return catalogueWork.jobs.record.run(data as Parameters<typeof catalogueWork.jobs.record.run>[0]);
  });
  const shelf = { take: vi.fn(async (key: string) => key.startsWith('["opening galaxy"') ? stored : undefined), give: vi.fn() };
  const jobs = new Jobs({ size: 1, run, stop() {} }, undefined, shelf), another = new Jobs({ size: 1, run, stop() {} }, undefined, shelf);
  try {
    const ready = await initialGalaxy(jobs, catalogue, options);
    expect(ready).toMatchObject({ ok: true, value: { opened: stored } });
    expect(run.mock.calls.map(([, job]) => job)).toEqual(['record']);
    run.mockClear();
    run.mockImplementationOnce(async () => failed({ kind: 'halo', address: HOME, message: 'The stored halo is gone' }));
    const recovered = await initialGalaxy(another, catalogue, options);
    expect(recovered).toMatchObject({ ok: true, value: { opened: stored } });
    expect(run.mock.calls.map(([, job]) => job)).toEqual(['record', 'pick', 'record']);
    expect(shelf.give).toHaveBeenCalledWith(expect.any(String), stored);
  } finally { jobs.stop(); another.stop(); }
});
