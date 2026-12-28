import { afterEach, expect, it, vi } from 'vitest';
import { PRESETS } from '../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { StarField } from '../../../../src/search/distance/far';
import { numberedStar } from '../../../../src/session/galaxy/numbered-star';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

it('looks a star up in a worker of its own, which ends with the answer, and says when there is none', async () => {
  const scope = { onmessage: undefined as ((event: { data: unknown }) => void) | undefined, postMessage: (_: unknown) => {} };
  vi.stubGlobal('self', scope);
  await import('../../../../src/session/workers/star.worker');
  let ended = 0;
  const make = () => {
    const worker = { onmessage: (_: { data: unknown }) => {}, terminate() { ended++; }, postMessage(data: unknown) {
      const sent = structuredClone(data);
      scope.postMessage = reply => { const back = structuredClone(reply); queueMicrotask(() => { worker.onmessage({ data: back }); }); };
      queueMicrotask(() => { scope.onmessage!({ data: sent }); });
    } };
    return worker as unknown as Worker;
  };
  const params = PRESETS.spiral, galaxySeed = 7, [near] = new StarField(params, galaxySeed).ring([.5, 0, 0], 0);
  const found = await numberedStar({ params, galaxySeed, star: near!.in! }, make);
  expect(found.ok && found.value).toMatchObject({ seed: near!.seed, at: near!.at });
  expect(await numberedStar({ params, galaxySeed, star: [9, 1e6, 1e6, 1e6, 0] }, make)).toEqual({ ok: false, error: { kind: 'no-star' } });
  expect(ended).toBe(2);
}, 120000);
