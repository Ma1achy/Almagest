import { afterEach, expect, it, vi } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { defaultCamera, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { createSurfaceHitGrid, writeSurfaceHit } from '../../../../../src/engine/render/picture/contract';
import { LIGHT_COMPUTE_PIPELINES } from '../../../../../src/engine/render/picture/screen.gpu';
import { LOOK_COMPUTE_PIPELINES } from '../../../../../src/engine/render/camera/developed/chain.gpu';
import { designNamed } from '../../../../../src/session/worlds/design';
import { present } from '../../../names/present';
import { valueOf } from '../../../names/value';
import before from '../../../../fixtures/looks/world-tones.json';
import { strictGpuDevice } from '../picture/strict-device';
import { histogram, step, type Patch } from './meter/planet';
import { worldCases } from './world-cases';
import { newTone, screenOf } from './world-film';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

// source: world-film.test.ts, above this light the old film drew the colours to one
const SIDE = 32, FLATTENS = .6;

async function pageOn(chosen?: string) {
  const { scene: bodies } = present(designNamed('kind-spring-air') ?? null), world = present(bodies.spheres.find(({ albedo }) => albedo !== undefined) ?? null);
  const sim = strictGpuDevice(), host = valueOf(await FlatHost.create(sim.device, sim.canvas)), scene = new FlatScene(), frames = { scene: bodies.frame, known: [bodies.frame] };
  scene.space(bodies.frame);
  const [x, y, z] = world.position, camera: CameraState = { ...defaultCamera(SIDE, SIDE), mode: 'fly', place: undefined, flyPos: [x, y, z + 1.0001 * world.radiusM], flyQuat: [0, 0, 0, 1] };
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: bodies.frame.id, time: 0n }, { budget: 1, errorPx: 1 }, scene);
  const ground = createSurfaceHitGrid(SIDE, SIDE);
  for (let i = 0; i < SIDE * SIDE; i++) writeSurfaceHit(ground, i % SIDE, Math.floor(i / SIDE), { distanceM: 60, normal: [0, 0, 1], emittedWm2Sr: [1, 1, 1], reflectedWm2Sr: [0, 0, 0], transmission: [0, 0, 0], emitterId: 1 });
  host.picture.add({ needs: ['scene'], bytes: 0, chipMs: null, prepare: () => false, draw: () => false, destroy() {}, name: 'surface', giveLight(_, picture) { picture.surfaceHits = ground; return succeeded(undefined); } });
  host.lightMode = 'light';
  let atS = 0;
  const frame = { scene, camera, frames, reading, force: false }, show = () => {
    host.see(undefined, chosen, { camera, frames, galaxy: bodies.frame.id, bodies, moment: 0n, viewerS: atS += 1 / 60 });
    if (host.prepare(frame)) host.draw(frame);
    return sim.dispatches.map(({ label }) => label);
  };
  show();
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), 10_000);
  await vi.waitFor(() => { show(); expect(sim.createComputePipelineAsync.mock.calls.length).toBeGreaterThanOrEqual(LIGHT_COMPUTE_PIPELINES + LOOK_COMPUTE_PIPELINES); }, 10_000);
  await vi.waitFor(() => { expect(show()).toContain('Look tone'); }, 10_000);
  show();
  const words = (label: string) => {
    const [, , data] = present(sim.write.mock.calls.filter(([buffer]) => (buffer as { label: string }).label === label).at(-1) ?? null);
    return Float32Array.from(data as Float32Array);
  };
  const shares = sim.write.mock.calls.filter(([buffer]) => (buffer as { label: string }).label === 'Look meter numbers').map(([, , data]) => (data as Float32Array)[4]!);
  return { shares, faults: reading.faults, meter: words('Look meter numbers'), look: words('Look numbers') };
}

it('develops the ground of a world on the film of worlds when the visitor has chosen nothing', async () => {
  const { faults, meter, look, shares } = await pageOn(), sunlit = before[0]!, white = meter[52]!;
  expect(faults).toEqual([]);
  expect(shares[0]).toBe(1);
  expect(Math.max(...shares.slice(1), 0)).toBeLessThan(.5);
  expect([look[55], meter[47], meter[56], meter[57]]).toEqual([1, 1, 1, 1]);
  const patches: Patch[] = [[.1, white * .02], [.2, white * .1], [.3, white * .2], [.25, white * .3], [.05, white * .7], [.1, 0]];
  meter[4] = 1;
  const state = step(meter, histogram(patches, meter)), { pixels } = worldCases()[0]!;
  expect(state[148]! / white).toBeGreaterThan(.1);
  expect(state[148]! / white).toBeLessThan(3);
  state[148] = sunlit.level[4]!;
  state[154] = 1;
  // source: 3c32690e3, a lamp at night keeps the brightness that the film gives it; without that rule the ground is that of the old film, and with it moved by less than half a step of the screen
  const tone = newTone(), rule = 'mix(darkened, exposed, b / max(a + b, 1e-37))', plain = screenOf(tone.replace(rule, 'darkened'), 'look_encoded', look, state, pixels);
  expect(tone).toContain(rule);
  screenOf(tone, 'look_encoded', look, state, pixels).forEach((row, k) => { row.forEach((shown, c) => { expect(Math.abs(shown - plain[k]![c]!), String(k)).toBeLessThan(.5 / 255); }); });
  plain.forEach((row, k) => { const old = sunlit.screen[k]!, top = Math.max(...old); row.forEach((shown, c) => { if (top < FLATTENS || old[c] === top) expect(Math.abs(shown - old[c]!), String(k)).toBeLessThan(1e-4); }); });
}, 60_000);

it('leaves a look the visitor has chosen alone on the same ground', async () => {
  const { meter, look } = await pageOn('signature');
  expect([look[55], meter[52], meter[56]]).toEqual([0, 0, 0]);
}, 60_000);
