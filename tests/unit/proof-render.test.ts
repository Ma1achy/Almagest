import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { pictureResult, scan, type Image, type Pair } from '../../src/app/measure/proof-picture';
import { hostReadings, transitions, type Counts } from '../../src/app/measure/proof-counters';
import { RENDERING, holeRadius } from '../../src/app/measure/proof-paths';
import { check, lanes, ringTarget } from '../../src/app/measure/proof-targets';
import type { Picture } from '../../src/app/measure/picture-data';
import { TOUR } from '../../src/app/measure/proof-tour';
import type { FrameRecord } from '../../src/app/measure/frame-record';
import { livingScene } from '../../src/kinds/planet/living/example';
import { inSlices } from '../../src/makers/galaxy/slices';
import { bookOf, showBook, type RingBook } from '../../src/kinds/ring/book';
import { gravityM } from '../../src/kinds/black-hole';
import { bodyFrame } from '../../src/engine/body/frame';
import { systemFrames } from '../../src/engine/body/scene';
import { flightFrames } from '../../src/universe/scene-frames';
import { along, unit } from '../../src/engine/solid/vec';
import { flyPose } from '../../src/app/bench/load-place';
import { facing } from '../../src/ui/travel';

const image = (level: number, width = 8, height = width): Image =>
  ({ width, height, planar: new Float32Array(width * height * 3).fill(level) });
const display = (level: number) => ({ width: 8, height: 8, data: new Uint8ClampedArray(8 * 8 * 4).fill(level) });
function picture(): Pair {
  return { on: image(1), off: image(0), moving: display(55), still: display(55),
    target: { count: 3, expected: [64, 64, 64], mask: () => true } };
}
const compare = (a: Pair, b: Pair = picture(), id = 'stars') => pictureResult(id, id, [scan(a, 0), scan(b, 1, a)]);
describe('proof pictures', () => {
  it('uses one list and one guarded headless runner', () => {
    expect(TOUR.map(x => x.id)).toEqual([
      'frames', 'detail', 'field', 'clock', 'spectrum', 'light', 'lens', 'lenses', 'hosts', 'feet', 'cost',
      'dust', 'nebulae', 'rings', 'stars', 'hole', 'air', 'ground', 'sea', 'objects', 'far', 'flight',
    ]);
    expect(RENDERING).toHaveLength(11);
    const text = readFileSync('tools/proof/tour.mjs', 'utf8');
    expect(text.indexOf('mayStart();')).toBeLessThan(text.indexOf('await openBrowser('));
    expect(text.indexOf('await guardPage(')).toBeLessThan(text.indexOf('page.goto('));
    for (const token of ['handMarch()', 'await state.finish()', 'judge(', 'await runTour(', 'proofTable(', 'image/png']) expect(text).toContain(token);
  });
  for (const { id, name } of RENDERING) it(name + ' detects a lost frame even with bright surroundings', () => {
    const pair = picture(), b = picture();
    expect(compare(pair, b, id).status).toBe('pass');
    b.target.count = 0;
    expect(compare(pair, b, id).status).toBe('fail');
    b.target.count = 1;
    b.target.mask = (x, y) => x < 1 && y < 1;
    b.target.expected = [1, 1, 1];
    b.moving.data.fill(0, 0, 3);
    expect(compare(pair, b, id).measured).toContain('moving/still in footprint 0');
    expect(compare(pair, b, id).status).toBe('fail');
    b.moving = display(55);
    b.off = image(1);
    expect(compare(pair, b, id).status).toBe('fail');
  });
  it('rejects channel loss, non-finite light, negatives, wrong flux, displaced light, missing frames and flicker', () => {
    const black = { ...picture(), moving: display(0), still: display(0) };
    expect(compare(black, black).status).toBe('fail');
    expect(scan(black, 0).missing).toBe(3);
    const lostBlue = picture();
    for (let i = 2; i < lostBlue.moving.data.length; i += 4) lostBlue.moving.data[i] = 0;
    expect(scan(lostBlue, 0).missing).toBe(1);
    for (const corrupt of [
      (b: Pair) => b.on.planar.fill(0, 0, 64),
      (b: Pair) => b.off!.planar[3] = NaN,
      (b: Pair) => b.on.planar[64] = -1,
      (b: Pair) => b.on.planar[64] = Infinity,
      (b: Pair) => b.on.planar.fill(5),
      (b: Pair) => b.on.planar.fill(.2, 64, 128),
      (b: Pair) => { b.target.mask = x => x < 2; b.target.inward = true; },
      (b: Pair) => b.moving = display(62),
      (b: Pair) => b.target.tests = [check('radius', 6, 2, 4)],
    ]) {
      const b = picture();
      corrupt(b);
      expect(compare(picture(), b).status).toBe('fail');
    }
    expect(pictureResult('test', 'test', [scan(picture(), 0), scan(picture(), 2)]).status).toBe('fail');
    expect(pictureResult('test', 'test', []).status).toBe('cannot judge');
    const b = picture();
    delete b.off;
    expect(compare(picture(), b).status).toBe('cannot judge');
    b.on.planar[0] = -1;
    expect(compare(picture(), b).status).toBe('fail');
  });
  it('measures extinction against the same sight lines without dust', () => {
    const a = picture(), tau = new Float32Array(64).fill(.05);
    tau.fill(2, 0, 32);
    a.off = image(1);
    for (let i = 0; i < 192; i++) a.on.planar[i] = Math.exp(-tau[i % 64]!);
    const judge = (cuts = 0) => {
      a.target = lanes(a.on, a.off!, tau, 64, cuts);
      return compare(a, a, 'dust');
    };
    expect(judge().status).toBe('pass');
    expect(judge(1).status).toBe('fail');
    a.on.planar.fill(.99, 64, 96);
    expect(judge().status).toBe('fail');
    a.on.planar.fill(1);
    expect(judge().status).toBe('fail');
  });
  it('projects the radii and pole of the giant and catches a blank annulus', async () => {
    const scene = livingScene('giant'), ball = scene.spheres.find(s => s.ring)!;
    const frames = flightFrames(1, systemFrames(scene)), to = unit([1, 0, -.5]);
    const camera = flyPose(128, 128, 50, scene.frame, along(ball.position, to, -8 * ball.radiusM),
      facing(to, ball.spin!.pole), frames, true);
    const f = bodyFrame(scene, camera, frames, { channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]], z: 0 });
    const on = image(1, 128), off = image(1, 128), target = ringTarget(f, on, off, 1);
    const a = { on, off, target, moving: display(55), still: display(55) };
    expect(scan(a, 0).area).toBeGreaterThan(100);
    expect(target.mask!(64, 64, 64 * 128 + 64)).toBe(false);
    expect(compare(a, a, 'rings').status).toBe('fail');
    const shows = vi.fn(function* () { return () => [1, 1, 1]; });
    showBook(ball, { shows } as unknown as RingBook);
    const pictured = f.order.find(b => b.id === ball.id)!;
    expect(bookOf({ ...pictured })).toBeUndefined();
    const lit = ringTarget(f, on, off, 1, await inSlices(bookOf(pictured)!.shows()));
    expect(shows).toHaveBeenCalledOnce();
    expect(lit.predictedLight).toBeGreaterThan(0);
    expect(RENDERING[2].view.unavailable).toContain('hand-built');
    showBook(ball, null);
    ball.ring!.inner = ball.ring!.outer;
    expect(scan({ ...a, target: ringTarget(f, on, off, 1) }, 0).area).toBe(0);
  });
  it('predicts a Schwarzschild shadow and counts a one-frame loss during a smooth flight', () => {
    const radius = gravityM(1e7);
    expect(holeRadius(1e5, 1e5 * radius, 1e7)).toBeCloseTo(3 * Math.sqrt(3), 3);
    const frames = [1, 2, 0, 3].map(rings => ({ rings, stars: 8, radiiPx: new Map<string, number>() } as Counts));
    const t = transitions(frames);
    expect(t.blinks).toEqual(1);
    expect(t.changes).toContain('rings +4/−2');
    expect(transitions(frames.slice(0, 3)).blinks).toEqual(0);
    frames[0]!.radiiPx.set('moon', 4);
    frames[2]!.radiiPx.set('moon', 5);
    expect(transitions(frames.slice(0, 3)).blinks).toEqual(1);
  });
  it('requires actual surface and point host draws and dust dispatches', () => {
    const trace = (name: string, draws: number, dispatches: number) => ({ name, inFrame: true, draws, dispatches });
    const surface = { passes: [trace('things seen', 4, 0), trace('points seen', 1, 0), { ...trace('points seen', 8, 0), inFrame: false }] } as FrameRecord;
    const sky = { passes: [trace('dust march', 0, 7), trace('raster-tiles', 0, 6)] } as FrameRecord;
    expect(hostReadings(surface, sky, 11, 12, 13).map(r => [r.draws, r.bytes])).toEqual([[4, 11], [7, 12], [1, 13]]);
  });
});

it('checks the resident parent when a requested level is absent', async () => {
  const { residentTexelPx } = await import('../../src/app/measure/proof-live');
  const texel = (last: number) => residentTexelPx({ find: p => p.level <= last ? 1 : -1 },
    0, 3200, [0, 0, 1], 100, 160, 1.2);
  expect(texel(7)).toEqual(1.25);
  expect(texel(6)).toEqual(2.5);
  expect(() => texel(-1)).toThrow('0 resident');
});

it('reports sanitised non-finite values even when the returned image looks clean', async () => {
  const { checkedPixels } = await import('../../src/app/measure/proof-counters');
  const { sanitise } = await import('../../src/engine/gpu/finite');
  const stats = { nonFiniteCount: 3 };
  const a = picture();
  a.on.planar[0] = NaN;
  sanitise(a.on.planar, () => {}, stats);
  const result = compare(a);
  expect(result.status).toEqual('pass');
  expect(checkedPixels(result, 3, stats.nonFiniteCount).status).toEqual('fail');
  expect(checkedPixels(result, 4, stats.nonFiniteCount).status).toEqual('pass');
});

it('runs both dust paths, pairs the same poses, and keeps an early failure when a later view is missing', async () => {
  const { rendering } = await import('../../src/app/measure/proof-render');
  const { Missing } = await import('../../src/app/measure/missing');
  const { findPlace } = await import('../../src/app/bench/places');
  const dust = RENDERING[0], saved: string[] = [], poses: number[] = [];
  const place = (id: 'galaxy' | 'disc') => ({ place: findPlace(id), at: (t: number) => t });
  const tau = new Float32Array(64).fill(.05);
  tau.fill(2, 0, 32);
  let broken = false;
  const visit = {
    signal: new AbortController().signal, note() {}, pose(t: number) { poses.push(t); },
    session: { clock: { now: 0n }, markDirty() {}, renderer: {
      inspection: { parts: '', pool: { dustUsed: 50 }, land: { made: {} }, items: {} },
      async marchReport(draw: () => Promise<void>) {
        await draw();
        return { rays: 64, walkCut: 0, stepCut: 0, singleCut: 0, contentMiss: 0, overlapDrop: 0 };
      },
    } },
    async open() {
      if (broken) throw new Missing('Disc unavailable');
      return place('disc');
    },
    async draw(_: boolean, capture?: (p: ReturnType<typeof display>) => void) { capture?.(display(85)); },
    async pixels(stage: string) {
      if (stage === 'tauV') return { planar: tau };
      const frame = image(1);
      if (stage === 'raster' && !broken) for (let i = 0; i < 192; i++) frame.planar[i] = Math.exp(-tau[i % 64]!);
      return frame;
    },
  };
  const run = () => rendering(visit as unknown as Parameters<typeof rendering>[0], dust,
    place('galaxy') as unknown as Parameters<typeof rendering>[2], async (id, label) => { saved.push(id + label); });
  const good = await run();
  expect(good.status, good.measured).toBe('pass');
  expect(poses.slice(1, 8)).toEqual(poses.slice(8, 15));
  expect(new Set(saved).size).toEqual(8);
  broken = true;
  const fault = await run();
  expect(fault.status).toBe('fail');
  expect(fault.measured).toContain('0/32 pixels');
  expect(fault.measured).toContain('Disc unavailable');
});

it('reports the absent device for every live view and refuses staged scenes before taking the camera', async () => {
  const { runTour } = await import('../../src/app/measure/proof-tour');
  const { proofTable } = await import('../../src/app/measure/proof');
  const noDevice = { renderer: { ready: false } } as Parameters<typeof runTour>[0];
  const saved: string[] = [];
  const rows = await runTour(noDevice, {} as HTMLCanvasElement, { widthPx: 64, async save(id) { saved.push(id); } });
  const ids = (state: string) => rows.filter(r => r.status === state).map(r => r.id);
  expect(ids('missing')).toEqual(['frames', 'detail', 'field', 'clock', 'spectrum', 'light', 'hosts', 'cost']);
  expect(ids('cannot judge')).toEqual(['dust', 'stars', 'air', 'ground', 'sea', 'objects', 'far', 'flight']);
  expect(rows.filter(r => r.measured.includes('WebGPU'))).toHaveLength(16);
  expect(ids('not in yet')).toEqual(['lenses', 'feet', 'nebulae', 'rings', 'hole']);
  expect(ids('pass')).toEqual(['lens']);
  expect(saved).toEqual(['lens']);
  const table = proofTable(rows);
  expect(table).toContain('Check\tResult\tSources\tMeasured');
  for (const source of ['clusters.json', 'cottage', 'Cassiopeia', 'giant', 'fedHole']) expect(table).toContain(source);
});

it('shows the same bent monochrome grid it saves and measures the engine bend', async () => {
  const { runTour } = await import('../../src/app/measure/proof-tour');
  const { bends } = await import('../../src/app/measure/proof-lens');
  const { gridRad, gridLawRad } = bends();
  expect(gridRad).toBeGreaterThan(0);
  expect(gridRad / gridLawRad).toBeCloseTo(1, 10);
  let shown: Picture | undefined;
  const [result] = await runTour({} as never, {} as HTMLCanvasElement, { only: 'lens', widthPx: 129,
    grid(p) { shown = p; }, async save(id, label, picture) {
      expect(id).toBe('lens');
      expect(label).toContain('Debug');
      expect(picture).toBe(shown);
    } });
  expect(result!.measured).toContain('Measured/expected radians');
  expect(result!.sources.join()).toContain('far plane');
  const { data, width } = shown!;
  expect(width).toBe(129);
  let offGrid = 0;
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    if (data[i] !== data[i + 1] || data[i] !== data[i + 2] || data[i + 3] !== 255) throw Error('Coloured grid');
    if (x % 8 === 4 && y % 8 === 4 && data[i]! > 128) offGrid++;
  }
  expect(offGrid).toBeGreaterThan(0);
  expect(data[0]).toBe(0);
});

it('releases the camera and restores the previous session after an interrupted visit', async () => {
  const { Visit } = await import('../../src/app/measure/proof-session');
  const session = {
    camera: { width: 800 }, params: { seed: 9 }, activeScenario: { id: 'test' }, obs: { exposureGlide: true },
    customBands: ['a', 'b', 'c'], debug: { showOctree: false }, scriptedRafActive: false, timelinePlaying: true,
    continuousRender: true, frameSeconds: .1, clock: { now: 88n }, starSystem: { saved: null, close() {} },
    renderer: { gpu: { probeArea: false }, bodies: null, device: {}, ready: true },
    applyPreset() {}, setBodies() {}, syncInstrument() {}, markModelDirty() {}, markDirty() {},
  };
  const controller = new AbortController();
  const start = () => new Visit(session as unknown as ConstructorParameters<typeof Visit>[0],
    {} as HTMLCanvasElement, controller.signal, 256, () => {});
  const visit = start();
  expect(session.scriptedRafActive).toEqual(true);
  expect(() => start()).toThrow('camera is in use');
  session.camera.width = 128;
  session.clock.now = 0n;
  session.debug.showOctree = true;
  session.obs.exposureGlide = false;
  session.frameSeconds = .01;
  controller.abort();
  await expect(visit.beat()).rejects.toThrow();
  visit.close();
  expect(session).toMatchObject({ camera: { width: 800 }, clock: { now: 88n }, debug: { showOctree: false },
    obs: { exposureGlide: true }, frameSeconds: .1, scriptedRafActive: false, timelinePlaying: true, continuousRender: true });
});
