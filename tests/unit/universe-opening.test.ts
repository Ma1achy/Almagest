import { NONE } from '../../src/universe/common';
// How a session opens, leaves and changes its universe: the real code of session/renderer-session.ts, with workers that answer from a small list.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NO_FLY_INPUT } from '../../src/session/renderer-session';
import { decodeStateFromHash, encodeStateToHash, snapshotViewportState } from '../../src/engine/export';
import type { Call, Post } from '../../src/universe/pool';
import { fakeSession } from './interface/rig';
import { fake, KEPT } from './universe-fake';
import { keyOf } from '../../src/universe/sky';

/** What `pick` answers, by the seed of the universe that is asked; it may wait. */
let picks: (seed: number) => Promise<unknown>, workers: { seed: number; ended: boolean }[] = [];
class FakeWorker {
  onmessage: Post['onmessage'] = null; onerror = null; onmessageerror = null;
  private readonly inner = fake(); private readonly me = { seed: 1, ended: false };
  constructor() { workers.push(this.me); this.inner.onmessage = m => { if (!this.me.ended) this.onmessage?.(m); }; }
  postMessage(m: Call) {
    if (m.method === 'open') this.me.seed = (m.args[0] as { seed?: number }).seed ?? 1;
    if (m.method !== 'pick') return this.inner.postMessage(m);
    picks(this.me.seed).then(value => { if (!this.me.ended) this.onmessage?.({ data: { id: m.id, value } } as never); }, (e: Error) => { if (!this.me.ended) this.onmessage?.({ data: { id: m.id, error: e.message } } as never); });
  }
  terminate() { this.me.ended = true; }
}
const wait = (ms = 5) => new Promise(done => setTimeout(done, ms));
function begun() {
  const s = fakeSession('spiral');
  // This session is put together without its constructor: the fields begin as the class has them.
  Object.assign(s, { universe: null, universeAsked: false, beginning: null, coming: null, refused: '' }); Object.assign(s.renderer, { universe: null, canPrepare: false, sceneState: () => 'shown' });
  s.obs.enableDeepField = true;
  const frame = () => (s as unknown as { followUniverse(dt: number, fly: typeof NO_FLY_INPUT): void }).followUniverse(.05, NO_FLY_INPUT);
  const until = async (done: () => boolean) => { for (let i = 0; i < 400 && !done(); i++) { frame(); await wait(); } expect(done()).toBe(true); };
  return { s, frame, until };
}
const NOTHING = 'Nothing like that within reach', far = KEPT[1]!.at, other = KEPT[2]!.at;
beforeEach(() => { workers = []; picks = () => Promise.resolve(far); vi.stubGlobal('Worker', FakeWorker); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('opens the universe of the seed in a galaxy of its own', async () => {
  const { s, until } = begun(); s.obs.universeSeed = 7; const there = s.beginUniverse('barred'); await until(() => !!s.universe); await there;
  expect(s.universe!.seed).toBe(7); expect(s.obs.universeAt).toBe(keyOf(far)); expect(workers.every(w => w.seed === 7)).toBe(true);
});
it('brings the old universe back when another could not be made', async () => {
  const { s, frame, until } = begun(); await until(() => !!s.universe); const params = JSON.stringify(s.params);
  picks = () => Promise.reject(new Error(NOTHING)); s.obs.universeSeed = 7; let why = '';
  const failed = s.beginUniverse('void').catch((e: Error) => { why = e.message; delete s.obs.universeSeed; }); await until(() => !!why); await failed;
  expect(why).toContain(NOTHING); await until(() => !!s.universe); expect(s.universe!.seed).toBe(1); expect(s.renderer.universe).toBe(s.universe); expect(JSON.stringify(s.params)).toBe(params);
  frame(); expect(s.universe).not.toBeNull();
});
it('does not ask at every frame for what cannot be opened, but asks again when the settings change', async () => {
  const { s, frame, until } = begun(); picks = () => Promise.reject(new Error(NOTHING)); s.obs.universeSeed = 7;
  for (let i = 0; i < 40; i++) { frame(); await wait(1); } const hired = workers.length; for (let i = 0; i < 40; i++) { frame(); await wait(1); } expect(workers).toHaveLength(hired); expect(s.universe).toBeNull();
  delete s.obs.universeSeed; await until(() => !!s.universe); expect(s.universe!.seed).toBe(1);
});
it('lets a later opening of the same seed stop the earlier one before it touches the settings', async () => {
  const { s, frame, until } = begun(), answers: ((at: unknown) => void)[] = []; picks = () => new Promise(yes => { answers.push(yes); }); s.obs.universeSeed = 7;
  let told = ''; s.beginUniverse('spiral').catch((e: Error) => { told = e.message; }); for (let i = 0; i < 100 && answers.length < 1; i++) { frame(); await wait(); }
  const second = s.beginUniverse('elliptical'); for (let i = 0; i < 100 && answers.length < 2; i++) { frame(); await wait(); } expect(told).toBe('Another universe was asked for');
  answers[0]!(far); await wait(20); expect(s.obs.universeAt).toBeUndefined(); expect(s.universe).toBeNull();
  answers[1]!(other); await until(() => !!s.universe); await second; expect(s.obs.universeAt).toBe(keyOf(other));
});
it('follows an undo while a universe is on its way', async () => {
  const { s, frame, until } = begun(), answers: ((at: unknown) => void)[] = []; picks = () => new Promise(yes => { answers.push(yes); }); s.obs.universeSeed = 7;
  let told = ''; s.beginUniverse('spiral').catch((e: Error) => { told = e.message; }); for (let i = 0; i < 100 && !answers.length; i++) { frame(); await wait(); }
  delete s.obs.universeSeed; await until(() => !!s.universe); expect(told).not.toBe(''); expect(s.universe!.seed).toBe(1); answers[0]!(far); await wait(20); expect(s.obs.universeAt).toBeUndefined();
});
it.each([0, 1.5, -3, 2 ** 31, 'seven', null, 1])('reads a link whose seed is %s as the usual universe', async seed => {
  const { s, until } = begun(), { scene } = snapshotViewportState({ version: 'galaxy-jepa-s0-v4', params: s.params, camera: s.camera, obs: { ...s.obs, universeSeed: seed as number } }, null);
  const read = decodeStateFromHash(encodeStateToHash(scene as never))!; expect('universeSeed' in read.obs).toBe(false);
  Object.assign(s.obs, read.obs); await until(() => !!s.universe); expect(s.universe!.seed).toBe(1);
});
it('keeps a good seed in a link', () => {
  const { s } = begun(), { scene } = snapshotViewportState({ version: 'galaxy-jepa-s0-v4', params: s.params, camera: s.camera, obs: { ...s.obs, universeSeed: 819124411 } }, null);
  expect(decodeStateFromHash(encodeStateToHash(scene as never))!.obs.universeSeed).toBe(819124411);
});
it.each([0, 1.5, 'seven'])('does not open again for ever when the settings themselves hold %s', async seed => {
  const { s, frame, until } = begun(); (s.obs as { universeSeed?: unknown }).universeSeed = seed; await until(() => !!s.universe); const first = s.universe, hired = workers.length;
  for (let i = 0; i < 30; i++) { frame(); await wait(1); } expect(s.universe).toBe(first); expect(workers).toHaveLength(hired);
});
it('opens every scene even when background light is switched off', async () => {
  const { s, frame, until } = begun(); s.obs.enableDeepField = false; frame(); await until(() => !!s.universe); expect(workers.length).toBeGreaterThan(0);
  s.obs.enableDeepField = true; await until(() => !!s.universe); const u = s.universe, hired = workers.length; s.obs.enableDeepField = false; frame(); await wait(); expect(s.universe).toBe(u); expect(workers).toHaveLength(hired);
});

it('starts the chosen seed before Create and joins the very same pick', async () => {
  const { prepareOpening } = await import('../../src/session/arrival');
  const { s, until } = begun(), original = s.params.seed;
  const pick = vi.fn(async (_seed: number) => far);
  picks = pick;
  const prefetch = vi.fn();
  Object.assign(s.renderer, { canPrepare: true, prefetchScenario: prefetch });
  const stop = prepareOpening(s, 7, 'barred', NONE);
  await vi.waitFor(() => expect(prefetch).toHaveBeenCalledTimes(1));
  expect(s.params.seed).toBe(original);
  s.obs.universeSeed = 7;
  const opened = s.beginUniverse('barred');
  await until(() => !!s.universe);
  await opened;
  stop?.();
  expect(s.params.seed).toBe(prefetch.mock.calls[0]![0].seed);
  expect(pick.mock.calls).toEqual([[7]]);
  expect(workers.every(w => !w.ended)).toBe(true);
  s.universe!.close();
});

it('closes abandoned previews and ignores their late answers', async () => {
  const { prepareOpening } = await import('../../src/session/arrival');
  const { s } = begun(), original = s.params.seed;
  const answers: ((at: unknown) => void)[] = [];
  picks = () => new Promise(yes => answers.push(yes));
  prepareOpening(s, 7, 'spiral', NONE);
  await vi.waitFor(() => expect(answers).toHaveLength(1));
  const stop = prepareOpening(s, 9, 'spiral', NONE);
  await vi.waitFor(() => expect(answers).toHaveLength(2));
  expect(workers.filter(w => w.seed === 7).every(w => w.ended)).toBe(true);
  stop?.();
  for (const answer of answers) answer(far);
  await wait();
  expect(workers.every(w => w.ended)).toBe(true);
  expect(s.params.seed).toBe(original);
  expect(s.renderer.universe).toBeNull();
});
