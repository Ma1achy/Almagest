import { catalogueKey, RenderResources } from '../../src/engine/renderer';
import { expect, it, vi } from 'vitest';
import { EditCache } from '../../src/makers/galaxy/scene/edit-cache';
import { generateProceduralSplats, PRESETS } from '../../src/makers/galaxy/procedural';
import { CameraStarfieldRefiner, generateBaseStars, regionStars } from '../../src/makers/galaxy/subsystems/camera-starfield';

it('evicts by bytes and recency, including when replacing entries', () => {
  const cache = new EditCache<number>(10, 2);
  cache.put('a', 1, 3);
  cache.put('b', 2, 4);
  expect(cache.get('a')).toBe(1);
  cache.put('c', 3, 3);
  expect(cache.get('b')).toBeUndefined();
  cache.put('a', 4, 8);
  expect(cache.get('c')).toBeUndefined();
  cache.put('a', 5, 11);
  expect(cache.get('a')).toBeUndefined();
});

it('reuses stellar records across foreground edits and matches a fresh draw byte for byte', () => {
  const field = new CameraStarfieldRefiner();
  const draw = (nFgStars: number, seed: number, refiner = field) => {
    const model = generateProceduralSplats({...PRESETS.barred, nFgStars, seed});
    return refiner.setModel(JSON.stringify([nFgStars, seed]), model.structureCtx,
      model.resolvedStarLum1e6LsunR).baseStars;
  };
  const first = draw(10, 1300);
  expect(first.length).toBeGreaterThan(0);
  expect(draw(80, 1300) === first).toBe(true);
  expect(Buffer.from(first.buffer).equals(Buffer.from(draw(80, 1300, new CameraStarfieldRefiner()).buffer))).toBe(true);
  expect(draw(80, 1301) === first).toBe(false);
  expect(draw(10, 1300) === first).toBe(true);
});

it('replays the isolated base catalogue from the pre-dust worker snapshot', () => {
  let parallel: Float32Array | undefined;
  const data = generateProceduralSplats(PRESETS.spiral, {
    onBirthsReady(ctx, resolved) {
      const anchors = ctx.anchors.filter(a => a.kind === 1);
      const copy = structuredClone({...ctx, gas: null, anchors, superbubbles: []});
      parallel = generateBaseStars(copy, resolved, copy.params.nStellar, 1, copy.anchors).buf;
    },
  });
  const serial = new CameraStarfieldRefiner(false, 0, 0)
    .setModel('base', data.structureCtx, data.resolvedStarLum1e6LsunR).baseStars;
  expect(serial.length).toBeGreaterThan(0);
  // The stars of nebulae follow once the gas is known.
  expect(Buffer.from(serial.buffer, 0, parallel!.byteLength).equals(Buffer.from(parallel!.buffer))).toBe(true);
  expect(serial.length - parallel!.length).toBe(regionStars(data.structureCtx).buf.length);
});

it('notifies a history hit once, outside the input stack, without dispatching', async () => {
  const history = new EditCache<number>(10);
  const params = PRESETS.barred;
  const restored = Object.fromEntries(Object.entries(params).reverse()) as typeof params;
  expect(catalogueKey(restored)).toBe(catalogueKey(params));
  expect(catalogueKey({...params, seed: params.seed + 1})).not.toBe(catalogueKey(params));
  history.put(catalogueKey(restored), 1, 1);
  const renderer: RenderResources = Object.assign(Object.create(RenderResources.prototype), {
    history, builder: { postMessage() { throw Error('unexpected catalogue job'); } },
  });
  let calls = 0;
  expect(renderer.prepareEdit(params, 1, false, () => calls++)).toBe(params);
  expect(calls).toBe(0);
  await Promise.resolve();
  expect(renderer.prepareEdit(params, 1, false)).toBe(params);
  await Promise.resolve();
  expect(calls).toBe(1);
});

/** The part of the renderer that asks for scenes, with workers that answer when told. */
function asks(first = false) {
  const made: { name: string; jobs: { key: string; params: typeof PRESETS.barred }[]; over: boolean; onmessage?: (e: { data: object }) => void }[] = [];
  vi.stubGlobal('Worker', class { name: string; jobs: never[] = []; over = false; onmessage = undefined; constructor(_: URL, o: { name?: string }) { this.name = o.name ?? 'builder'; made.push(this); } addEventListener() {} postMessage(j: never) { this.jobs.push(j); } terminate() { this.over = true; } });
  vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
  const renderer = Object.assign(Object.create(RenderResources.prototype), { history: new EditCache(10), lastParamsEpoch: -1, lastModelKey: 'before', pendingSince: 0, currentData: first ? undefined : { structureCtx: { params: PRESETS.spiral } }, owner: { onOpticsReady: vi.fn() } }) as RenderResources;
  (renderer as unknown as { startBuilder(): void }).startBuilder();
  const answer = (w: (typeof made)[number]) => { const { key } = w.jobs.at(-1)!; w.onmessage!({ data: { key, data: {} } }); };
  return { renderer, made, answer };
}

it('waits for the worker however long the galaxy takes, and never makes it on the main thread as well', () => {
  vi.useFakeTimers(); try {
    const { renderer, made, answer } = asks(), p = PRESETS.barred; expect(renderer.prepareEdit(p, 2, false)).toBeNull();
    for (let s = 0; s < 20; s++) { vi.advanceTimersByTime(1000); expect(renderer.prepareEdit(p, 2, false)).toBeNull(); }
    expect(made).toHaveLength(1); expect(made[0]!.over).toBe(false); answer(made[0]!); expect(renderer.prepareEdit(p, 2, false)).toBe(p);
  } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
});

it('drops a job that is no longer wanted, also one begun ahead, and starts the wanted one at once', () => {
  try {
    const { renderer, made } = asks(); renderer.prefetchScenario(PRESETS.spiral); expect(renderer.prepareEdit(PRESETS.barred, 2, false)).toBeNull();
    expect(made.map(w => w.over)).toEqual([true, false]); const other = { ...PRESETS.barred, seed: 99 }; expect(renderer.prepareEdit(other, 3, false)).toBeNull();
    expect(made.map(w => w.over)).toEqual([true, true, false]); expect(made[2]!.jobs[0]!.params.seed).toBe(99);
  } finally { vi.unstubAllGlobals(); }
});

it('shows a quick version of a new scene until the whole one is there, but not of an edit', () => {
  try {
    const { renderer, made, answer } = asks(true), p = PRESETS.barred; expect(renderer.prepareEdit(p, 2, false)).toBeNull();
    expect(made.map(w => w.name)).toEqual(['builder', 'sketch']); answer(made[1]!); const quick = renderer.prepareEdit(p, 2, false)!;
    expect(quick).toMatchObject({ seed: p.seed, enableHiiNebulae: false }); expect(renderer.prepareEdit(p, 2, false)).toEqual(quick);
    (renderer as unknown as { sketch: { shown: boolean } }).sketch.shown = true; expect(renderer.prepareEdit(p, 2, false)).toBeNull();
    answer(made[0]!); expect(renderer.prepareEdit(p, 2, false)).toBe(p);
    const edit = asks(); edit.renderer.prepareEdit(p, 2, false); expect(edit.made.map(w => w.name)).toEqual(['builder']);
  } finally { vi.unstubAllGlobals(); }
});
