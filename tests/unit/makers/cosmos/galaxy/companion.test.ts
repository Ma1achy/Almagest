import { afterEach, expect, it, vi } from 'vitest';
import { startCatalogue } from '../../../../../src/makers/cosmos/galaxy/catalogue/prepare';
import { PRESETS } from '../../../../../src/makers/cosmos/galaxy/presets/procedural';
import { workerFaults } from '../../../../../src/core/workers/spawn';

afterEach(() => vi.unstubAllGlobals());

it('reports a refused companion and still makes the requested galaxy here', async () => {
  const params = { ...PRESETS.spiral, nStellar: 80, nDustEmit: 20 };
  let ready!: (value: unknown) => void;
  let refused!: (cause: unknown) => void;
  const done = new Promise((resolve, reject) => { ready = resolve; refused = reject; });
  const thread = { name: 'catalogue', location: { href: 'catalogue' }, postMessage(data: { key?: string }) { if (data.key) ready(data); }, onmessage: vi.fn() };
  vi.stubGlobal('self', thread);
  vi.stubGlobal('navigator', { hardwareConcurrency: 4 });
  vi.stubGlobal('Worker', class { constructor() { throw Error('disabled'); } });
  vi.stubGlobal('reportError', refused);
  startCatalogue(() => params, '', undefined, () => {}, ctx => ctx);
  thread.onmessage({ data: { key: 'requested', params, reuseStars: true } });
  expect(await done).toMatchObject({ key: 'requested' });
  expect(workerFaults.some(s => s.includes('galaxy worker') && s.includes('disabled'))).toBe(true);
});

it('returns a failed dispatch without rebuilding the delegated field', async () => {
  const params = { ...PRESETS.elliptical, nStellar: 1200, smallNebulae: false };
  let ready!: (value: unknown) => void;
  let refused!: (cause: unknown) => void;
  const done = new Promise((resolve, reject) => { ready = resolve; refused = reject; });
  const maps = vi.fn();
  const thread = { name: 'catalogue', location: { href: 'catalogue' }, postMessage(data: { key?: string }) {
    if (data.key) ready(data);
  }, onmessage: vi.fn() };
  vi.stubGlobal('self', thread);
  vi.stubGlobal('navigator', { hardwareConcurrency: 4 });
  vi.stubGlobal('Worker', class {
    postMessage() { throw Error('cannot transfer'); }
    terminate() {}
  });
  vi.stubGlobal('reportError', refused);
  startCatalogue(() => params, '', undefined, maps, ctx => ctx);
  thread.onmessage({ data: { key: 'requested', params, reuseStars: false } });
  const answer = await done;
  expect(maps).not.toHaveBeenCalled();
  expect(answer).toMatchObject({ key: 'requested', error: { kind: 'companion', cause: 'Error: cannot transfer' } });
});
