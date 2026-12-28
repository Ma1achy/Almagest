import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { decodeStateFromHash, encodeStateToHash, snapshotViewportState } from '../../../../src/engine/render/frame/export';
import { openUniverse, prepareOpening } from '../../../../src/session/flight/arrival';
import type { Host } from '../../../../src/session/universe';
import { NONE } from '../../../../src/universe/common';
import type { Call } from '../../../../src/universe/web/pool';
import { keyOf } from '../../../../src/universe/sky/index';
import { scenarioState } from '../../engine/run/config/scenario-state';
import { fake, KEPT } from '../fake';
import { fakeWorkerClass } from '../../helpers/worker';
import { succeeded } from '../../../../src/core/result';

let picks: (seed: number) => Promise<unknown>, workers: { seed: number; ended: boolean }[] = [];
const stateOf = new WeakMap<object, { inner: ReturnType<typeof fake>; me: { seed: number; ended: boolean } }>();
const FakeWorker = fakeWorkerClass<Call, unknown>(
  (m, worker) => {
    const { inner, me } = stateOf.get(worker)!;
    if (m.method === 'open') me.seed = (m.args[0] as { seed?: number }).seed ?? 1;
    if (m.method !== 'pick') return inner.postMessage(m);
    picks(me.seed).then(
      value => { if (!me.ended) worker.onmessage?.({ data: { id: m.id, value: succeeded(value) } }); },
      (e: Error) => { if (!me.ended) worker.onmessage?.({ data: { id: m.id, error: e.message } }); },
    );
  },
  (worker) => {
    const inner = fake(), me = { seed: 1, ended: false };
    workers.push(me);
    inner.onmessage = m => { if (!me.ended) worker.onmessage?.(m as { data: unknown }); };
    const orig = worker.terminate;
    worker.terminate = () => { me.ended = true; orig(); };
    stateOf.set(worker, { inner, me });
  },
);
const wait = (ms = 5) => new Promise(done => setTimeout(done, ms));
function hostOf(): Host {
  const { params, camera, obs } = scenarioState(800, 500, 'spiral');
  obs.enableDeepField = true;
  return {
    params, camera, obs, qualityTier: 'desktop_96k',
    renderer: { universe: null, canPrepare: false, sceneState: () => 'shown' },
    markDirty() {}, markModelDirty() {}, setCameraMode() {},
  };
}
const far = KEPT[1]!.at;
beforeEach(() => { workers = []; picks = () => Promise.resolve(far); vi.stubGlobal('Worker', FakeWorker); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('opens the universe of the seed in a galaxy of its own', async () => {
  const host = hostOf(); host.obs.universeSeed = 7;
  const u = await openUniverse(host, undefined, 'barred');
  expect(u.seed).toBe(7); expect(host.obs.universeAt).toBe(keyOf(far)); expect(workers.every(w => w.seed === 7)).toBe(true);
  u.close();
});
it.each([0, 1.5, -3, 2 ** 31, 'seven', null, 1])('reads a link whose seed is %s as the usual universe', async seed => {
  const host = hostOf(), { scene } = snapshotViewportState({ version: 'galaxy-jepa-s0-v4', params: host.params, camera: host.camera, obs: { ...host.obs, universeSeed: seed as number } }, null);
  const read = decodeStateFromHash(encodeStateToHash(scene as never))!; expect('universeSeed' in read.obs).toBe(false);
  Object.assign(host.obs, read.obs);
  const u = await openUniverse(host);
  expect(u.seed).toBe(1);
  u.close();
});
it('keeps a good seed in a link', () => {
  const host = hostOf(), { scene } = snapshotViewportState({ version: 'galaxy-jepa-s0-v4', params: host.params, camera: host.camera, obs: { ...host.obs, universeSeed: 819124411 } }, null);
  expect(decodeStateFromHash(encodeStateToHash(scene as never))!.obs.universeSeed).toBe(819124411);
});

it('starts the chosen seed before Create and joins the very same pick', async () => {
  const host = hostOf(), original = host.params.seed;
  const pick = vi.fn(async (_seed: number) => far);
  picks = pick;
  const prefetch = vi.fn();
  Object.assign(host.renderer, { canPrepare: true, prefetchScenario: prefetch });
  const stop = prepareOpening(host, 7, 'barred', NONE);
  await vi.waitFor(() => expect(prefetch).toHaveBeenCalledTimes(1));
  expect(host.params.seed).toBe(original);
  host.obs.universeSeed = 7;
  const u = await openUniverse(host, undefined, 'barred');
  stop?.();
  expect(host.params.seed).toBe(prefetch.mock.calls[0]![0].seed);
  expect(pick.mock.calls).toEqual([[7]]);
  expect(workers.every(w => !w.ended)).toBe(true);
  u.close();
});

it('closes abandoned previews and ignores their late answers', async () => {
  const host = hostOf(), original = host.params.seed;
  const answers: ((at: unknown) => void)[] = [];
  picks = () => new Promise(yes => answers.push(yes));
  prepareOpening(host, 7, 'spiral', NONE);
  await vi.waitFor(() => expect(answers).toHaveLength(1));
  const stop = prepareOpening(host, 9, 'spiral', NONE);
  await vi.waitFor(() => expect(answers).toHaveLength(2));
  expect(workers.filter(w => w.seed === 7).every(w => w.ended)).toBe(true);
  stop?.();
  for (const answer of answers) answer(far);
  await wait();
  expect(workers.every(w => w.ended)).toBe(true);
  expect(host.params.seed).toBe(original);
  expect(host.renderer.universe).toBeNull();
});
