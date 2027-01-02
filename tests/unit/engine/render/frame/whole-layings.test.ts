import { afterEach, expect, it, vi } from 'vitest';
import { failed, succeeded, type Result } from '../../../../../src/core/result';
import { defaultCamera, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import type { FlatFrame, Host } from '../../../../../src/engine/render/frame/hosts';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { LIGHT_COMPUTE_PIPELINES } from '../../../../../src/engine/render/picture/screen.gpu';
import type { AnswerFault } from '../../../../../src/universe/address/faces';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { strictGpuDevice } from '../picture/strict-device';

// source: OURS, the programs of the picture are loaded and opened in the background, a second or more beside other tests
const OPENS_MS = 60_000, SIDE = 32, PARTS = ['surface', 'water', 'solid'] as const;
type Part = typeof PARTS[number];
type Encoded = Result<void | readonly string[], AnswerFault>;

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function settled() {
  const sim = strictGpuDevice(), host = valueOf(await FlatHost.create(sim.device, sim.canvas)), frames = flightFrames(1), scene = new FlatScene();
  scene.space(frames.scene);
  let camera: CameraState = { ...defaultCamera(SIDE, SIDE), mode: 'fly' as const }, revision = 'one';
  const ready = new Set<Part>(PARTS), whole = new Map<Part, Encoded>();
  let reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, scene);
  let layings: Part[][] = [], laying: Part[] = [];
  for (const name of PARTS) host.picture.add({ name, needs: ['scene'], bytes: 0, chipMs: null, reusable: true, get surfaceRevision() { return revision; }, prepare: () => ready.has(name), draw: () => false, destroy() {}, holdsHits: () => true,
    encodeSurfaceHits(_, { target }) {
      if (name === PARTS.find(part => ready.has(part))) layings.push(laying = []);
      const sent = whole.get(name) ?? succeeded(undefined);
      if (sent.ok && !sent.value) { laying.push(name); target.markWritten(); }
      return sent;
    } } satisfies Host<FlatFrame>);
  host.lightMode = 'light';
  let nowMs = performance.now();
  const show = (afterMs = 16) => {
    nowMs += afterMs;
    layings = [];
    const frame = { scene, camera, frames, reading, force: false };
    if (host.prepare(frame)) host.draw(frame);
    return layings;
  };
  show();
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), OPENS_MS);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), OPENS_MS);
  await new Promise(resolve => setTimeout(resolve, 0));
  vi.stubGlobal('performance', { now: () => nowMs });
  const turn = () => { camera = { ...camera, fovYDeg: (camera.fovYDeg ?? 55) + 1 }; }, renew = () => { revision += '+'; reading = { ...reading }; };
  const settle = () => { for (let i = 0; i < 200 && (host.lightWaiting || i < 2); i++) show(); };
  return { host, ready, whole, show, settle, turn, renew };
}

const refused = failed({ kind: 'outside-law', law: 'solids', says: 'the table is not bound' } as const);

it.each(PARTS.flatMap(part => [[part, 'is not ready'], [part, 'is refused'], [part, 'leaves something out']] as const))('lays %s again in the next frame of a held picture after a laying in which it %s', async (part, how) => {
  const { host, ready, whole, show, settle } = await settled();
  if (how === 'is not ready') ready.delete(part); else whole.set(part, how === 'is refused' ? refused : succeeded(['its program']));
  settle();
  expect(host.lightStats!.lightSettled).toBe(1);
  expect(host.hitsLack.map(one => one.part)).toEqual([part]);
  if (how === 'is not ready') ready.add(part); else whole.delete(part);
  const layings = show(300);
  expect(layings.at(-1)).toEqual(PARTS);
  expect(host.hitsLack).toEqual([]);
  host.destroy();
});

it('lays the other parts though one is refused, and lays a whole picture once', async () => {
  const { host, whole, show, settle } = await settled();
  settle();
  expect(show()).toEqual([]);
  whole.set('surface', refused);
  const again = await settled();
  again.whole.set('surface', refused);
  again.settle();
  expect(again.show(300).at(-1)).toEqual(['water', 'solid']);
  expect(again.host.hitsLack).toEqual([{ part: 'surface', says: expect.stringContaining('the table is not bound'), whole: true }]);
  host.destroy();
  again.host.destroy();
});

it('asks a part that is refused for good a few times at once and then a few times a second, and the picture says that it is not whole', async () => {
  const { host, whole, show, settle } = await settled();
  whole.set('water', refused);
  settle();
  expect(host.lightStats!.lightSettled).toBe(1);
  expect(host.lightWaiting).toBe(true);
  expect(show(16)).toEqual([]);
  expect(show(300)).toHaveLength(1);
  expect(show(16)).toEqual([]);
  host.destroy();
});

/** The parts that the shown solids lack; those that the last laying lacked are hitsLack. */
const shownLack = (host: FlatHost) => (host as unknown as { laid: { short: readonly { part: string }[] } }).laid.short.map(one => one.part);

it.each(PARTS)('keeps the solids that are shown before a standing eye where a new laying has lost %s, until one is whole', async part => {
  const { host, ready, show, settle, renew } = await settled();
  settle();
  ready.delete(part);
  renew();
  expect(show().at(-1)).not.toContain(part);
  for (let i = 0; i < 40; i++) show(300);
  expect(host.hitsLack.map(one => one.part)).toEqual([part]);
  expect(shownLack(host)).toEqual([]);
  expect(host.lightWaiting).toBe(true);
  ready.add(part);
  expect(show(300).at(-1)).toEqual(PARTS);
  expect(host.hitsLack).toEqual([]);
  host.destroy();
});

it('shows a laying that lacks a piece after some seconds, and one that lacks no more than the shown one at once', async () => {
  const { host, whole, show, settle, renew } = await settled();
  settle();
  whole.set('water', succeeded(['its waves']));
  renew();
  show();
  expect(shownLack(host)).toEqual([]);
  for (let i = 0; i < 20; i++) show(300);
  expect(shownLack(host)).toEqual(['water']);
  renew();
  expect(show()).toHaveLength(1);
  expect(shownLack(host)).toEqual(['water']);
  host.destroy();
});

it.each(['water', 'solid'] as const)('lets newer ground in after some seconds where %s is made and can draw nothing, and names it', async part => {
  const { host, whole, show, settle, renew } = await settled();
  settle();
  whole.set(part, refused);
  renew();
  show();
  for (let i = 0; i < 15; i++) show(300);
  expect(shownLack(host)).toEqual([]);
  for (let i = 0; i < 10; i++) show(300);
  expect(shownLack(host)).toEqual([part]);
  host.destroy();
});

it('keeps the ground that is shown where the new one draws nothing, however long', async () => {
  const { host, whole, show, settle, renew } = await settled();
  settle();
  whole.set('surface', refused);
  renew();
  for (let i = 0; i < 200; i++) show(300);
  expect(shownLack(host)).toEqual([]);
  expect(host.hitsLack.map(one => one.part)).toEqual(['surface']);
  whole.delete('surface');
  renew();
  show(300);
  expect(host.hitsLack).toEqual([]);
  host.destroy();
});

it('holds one frame of a moving eye where a part is not ready, and never two, and says what it goes on without', async () => {
  const { host, ready, show, settle, turn } = await settled();
  settle();
  ready.delete('surface');
  turn();
  expect(show()).toEqual([]);
  expect(host.lightWaiting).toBe(true);
  turn();
  expect(show().at(-1)).toEqual(['water', 'solid']);
  expect(host.hitsLack.map(one => one.part)).toEqual(['surface']);
  expect(shownLack(host)).toEqual(['surface']);
  turn();
  expect(show()).toHaveLength(1);
  host.destroy();
});
