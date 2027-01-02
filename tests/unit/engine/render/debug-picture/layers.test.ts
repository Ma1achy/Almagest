import { afterEach, expect, it, vi } from 'vitest';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { GLYPHS } from '../../../../../src/engine/render/glyphs/dots';
import { requestedView, selectedView, selectView, type ViewHost } from '../../../../../src/engine/render/views/view-choice.dev';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { simulated } from '../../../session/device';

afterEach(() => vi.unstubAllGlobals());

it('keeps independently selected bare layers on the cell view and resets them with bare', () => {
  const visit: ViewHost = { debug: { ...DEBUG, showAxesAndDustBox: true }, obs: {}, markDirty: vi.fn() };
  selectView(visit, 'tree+marks+letters');
  expect(selectedView(visit)).toBe('tree+marks+letters');
  expect(visit.debug).toMatchObject({ showOctree: true, showAxesAndDustBox: true, layers: ['marks', 'letters'] });
  expect(requestedView('tree+wrong').ok).toBe(false);
  selectView(visit, 'bare');
  expect(visit.debug.layers).toBeUndefined();
  expect(visit.debug.showOctree).toBe(false);
});

it('filters draws and replays without losing the picture, catalogue storage or overlay lines', async () => {
  const { device, canvas, draw, write } = simulated();
  const host = valueOf(await FlatHost.create(device, canvas));
  const camera = defaultCamera(), frames = flightFrames(1), scene = new FlatScene(GLYPHS);
  const reading = makeFrame({ roots: ['test'], levels: { test: {
    here: () => [{ address: 'test' }], size: () => ({ distanceM: 1, radiusM: 1, errorM: 0 }), children: () => [],
    flat() {
      const space = scene.space(frames.scene);
      scene.triangle(space, [0,0,0], [1,0,0], [0,1,0], 1);
      scene.line(space, [0,0,0], [1,0,0], 1);
      scene.mark(space, 0, 0, 0, 1, 2);
      scene.text(space, [0,0,0], 'A', 1);
    },
  } } }, { address: frames.scene.id, camera, frames, time: 0n }, { budget: 1, errorPx: 1 }, scene);
  scene.line(0, [0,0,0], [0,1,0], 2);
  const { stride } = scene.marks;
  host.webMarks.update({ spans: Uint32Array.of(1, 1), words: new Uint32Array(stride), drawn: Uint32Array.of(1) }, stride);
  const frame = { camera, frames, scene, reading, force: false };
  const shown = () => {
    expect(host.prepare(frame)).toBe(true);
    host.draw(frame);
    draw.mockClear();
    return host.replay(scene, {} as GPUTextureView, {} as GPUTextureView).map(entry => entry.name);
  };
  expect(shown()).toEqual(['Patches', 'Lines', 'Catalogue marks 0', 'Marks', 'Letters']);
  write.mockClear();
  host.layers = [];
  expect(shown()).toEqual(['Lines']);
  expect(draw.mock.calls).toEqual([[2, 1, 2]]);
  host.layers = ['marks', 'letters'];
  expect(shown()).toEqual(['Lines', 'Catalogue marks 0', 'Marks', 'Letters']);
  host.layers = ['lines', 'patches'];
  expect(shown()).toEqual(['Patches', 'Lines']);
  expect(write).not.toHaveBeenCalled();
  expect(host.prepare(frame)).toBe(false);
  host.destroy();
});

it('tells that it waits for the draws of the bare view, and draws once they have come', async () => {
  const { device, canvas } = simulated(), host = valueOf(await FlatHost.create(device, canvas, false, true, true));
  const frames = flightFrames(1), scene = new FlatScene(GLYPHS);
  scene.line(scene.space(frames.scene), [0, 0, 0], [1, 0, 0], 1);
  const frame = { camera: defaultCamera(), frames, scene, force: false };
  expect(host.prepare(frame)).toBe(false);
  expect(host.drawsWaiting).toBe('Waiting for the draws of this view');
  await vi.waitFor(() => { expect(host.prepare(frame)).toBe(true); });
  expect(host.drawsWaiting).toBeUndefined();
  host.destroy();
});
