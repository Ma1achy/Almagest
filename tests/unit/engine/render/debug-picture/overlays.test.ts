import { afterEach, expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { pictureMode } from '../../../../../src/engine/render/picture/mode';
import { GLYPHS } from '../../../../../src/engine/render/glyphs/dots';
import { selectedView, selectView, type ViewHost } from '../../../../../src/engine/render/views/view-choice.dev';
import { frameMarks } from '../../../../../src/session/views/mark-selection';
import { showOverlay } from '../../../../../src/session/views/overlays.dev';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { strictGpuDevice } from '../picture/strict-device';
import { WebMarks } from '../../../../../src/engine/render/web/marks.gpu';

afterEach(() => vi.unstubAllGlobals());

it('holds catalogue replies in the worker row format until marks are drawn', () => {
  const { device, write } = strictGpuDevice();
  const scene = new FlatScene(GLYPHS), stride = scene.marks.stride;
  const catalogue = new WebMarks(device);
  const cell = 7, words = new Uint32Array(stride);
  catalogue.receive({ words, spans: Uint32Array.of(cell, 1), drawn: Uint32Array.of(cell) }, stride);
  catalogue.receive({ drawn: Uint32Array.of(cell) }, stride);
  expect(write).not.toHaveBeenCalled();
  expect(catalogue.count).toBe(0);
  catalogue.uploadReceived();
  expect(write).toHaveBeenCalledTimes(1);
  expect(catalogue.count).toBe(1);
  expect(catalogue.lastUploadBytes).toBe(words.byteLength);
});

it('keeps mark rows, uploads and passes at zero in the light picture, including before the light pipelines are ready', async () => {
  const { device, canvas, encoder, write } = strictGpuDevice();
  const beginPass = vi.mocked((encoder as unknown as GPUCommandEncoder).beginRenderPass);
  const host = valueOf(await FlatHost.create(device, canvas));
  const visit: ViewHost = { debug: { ...DEBUG }, obs: {}, markDirty: vi.fn() };
  const scene = new FlatScene(GLYPHS), frames = flightFrames(1), camera = defaultCamera(16, 12);
  const base = { camera, frames, address: frames.scene.id, time: 0n, viewChanged: true };
  const world = { roots: ['stars'], levels: { stars: {
    here: () => [{ address: 'star' }], size: () => ({ radiusM: 1, distanceM: 2, errorM: 0 }), children: () => [],
    flat() {
      const space = scene.space(frames.scene);
      scene.mark(space, 1, 0, 0, 0xffffffff, 2);
      scene.line(space, [0, 0, 0], [1, 0, 0], 0xffffffff);
      scene.text(space, [0, 0, 0], 'S', 0xffffffff);
    },
  } } };
  function paint() {
    const request = { ...base, debug: visit.debug };
    scene.markCollection = frameMarks(request);
    host.lightMode = pictureMode(visit.debug.system);
    host.markView = visit.debug.markView;
    host.markOverlays = visit.debug.overlays;
    const frame = { scene, frames, camera, force: true, reading: makeFrame(world, base, { errorPx: 1, budget: 1 }, scene) };
    host.prepare(frame);
    host.draw(frame);
    return frame.reading.faults;
  }

  expect(selectedView(visit)).toBe('none');
  expect(pictureMode(visit.debug.system)).toBe('light');
  expect(pictureMode('light-picture/plain')).toBe('light');
  paint();
  expect(scene.groups.map(group => group.count)).toEqual([0, 0, 0, 0]);
  expect(host.stats).toMatchObject({ marks: 0, markRows: 0, markPasses: 0, markWrittenBytes: 0 });
  expect(beginPass.mock.calls.map(([pass]) => pass.label)).toEqual(['Flat']);
  expect(write.mock.calls.some(([buffer]) => ['Marks', 'Lines', 'Letters', 'Catalogue marks'].includes(buffer.label))).toBe(false);

  valueOf(showOverlay(visit, 'star-marks', .5));
  valueOf(showOverlay(visit, 'letters', .75, true));
  expect(showOverlay(visit, 'star-marks', 1.5).ok).toBe(false);
  expect(visit.debug.overlays?.map(({ id, strength, through }) => [id, strength, through]))
    .toEqual([['star-marks', .5, false], ['letters', .75, true]]);
  paint();
  await vi.waitFor(() => {
    expect(paint()).toEqual([]);
    expect(host.stats.markPasses, JSON.stringify(host.stats)).toBe(2);
  }, { timeout: 15_000 });
  expect(scene.groups.map(group => group.count)).toEqual([0, 0, 1, 1]);
  expect(host.stats).toMatchObject({ markRows: 2, markPasses: 2 });
  expect(beginPass.mock.calls.map(([pass]) => pass.label)).toEqual(expect.arrayContaining(['Overlay star-marks', 'Overlay letters']));

  valueOf(showOverlay(visit, 'none'));
  selectView(visit, 'none');
  paint();
  expect(scene.groups.map(group => group.count)).toEqual([0, 0, 0, 0]);
  expect(host.stats).toMatchObject({ markRows: 0, markPasses: 0, markWrittenBytes: 0 });

  selectView(visit, 'bare');
  paint();
  expect(scene.groups.map(group => group.count)).toEqual([0, 2, 1, 1]);
  expect(host.stats).toMatchObject({ markRows: 4, markPasses: 1 });
  host.destroy();
});
