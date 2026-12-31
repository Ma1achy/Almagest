import { afterEach, expect, it, vi } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import type { FlatFrame, Host } from '../../../../../src/engine/render/frame/hosts';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { LIGHT_COMPUTE_PIPELINES } from '../../../../../src/engine/render/picture/screen.gpu';
import { giantPart } from '../../../../../src/kinds/land/planet/giants/globe/part';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { strictGpuDevice } from './strict-device';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const SIDE = 64, FRAMES = 400;

it('asks the rays again when a giant comes into the sky of a ground whose picture has settled', async () => {
  const sim = strictGpuDevice(), host = valueOf(await FlatHost.create(sim.device, sim.canvas)), frames = flightFrames(1), scene = new FlatScene();
  scene.space(frames.scene);
  const camera = { ...defaultCamera(SIDE, SIDE), mode: 'fly' as const };
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, scene);
  const idle = { needs: ['scene'] as const, bytes: 0, chipMs: null, prepare: () => true, draw: () => false, destroy() {} };
  const row = { key: 'rows', revision: 1, data: new Float32Array(256) };
  let come = false;
  host.picture.add({ ...idle, name: 'surface', reusable: true, encodeSurfaceHits(_, { target }) { target.markWritten(); return succeeded(undefined); } } satisfies Host<FlatFrame>);
  host.picture.add({ ...idle, name: 'volume', reusable: true, volumeShaderParts: () => [giantPart], giveLight(_, picture) {
    if (come) picture.add({ kind: 'custom-volume', address: 'behind', emitterId: 0, frame: 0, hookId: giantPart.hookId, unitM: 1e3, least: [-1, -6.2, -7], edge: 2, params: [1e3, 1, 0, 1e-3], blocks: [row, { ...row, key: 'own' }, { ...row, key: 'light' }] });
    return succeeded(undefined);
  } } satisfies Host<FlatFrame>);
  host.lightMode = 'light';
  const show = (force = false) => { const frame = { scene, camera, frames, reading: { ...reading, selectionId: come ? 2 : 1 }, force }; if (host.prepare(frame)) host.draw(frame); };
  show();
  await vi.waitFor(() => expect(sim.createComputePipelineAsync.mock.calls.length).toBeGreaterThanOrEqual(LIGHT_COMPUTE_PIPELINES));
  await vi.waitFor(() => expect(host.instrument).toBeDefined());
  await new Promise(resolve => setTimeout(resolve, 0));
  for (let i = 0; i < FRAMES && (host.lightWaiting || i < 3); i++) show();
  expect(host.lightStats!.lightSettled).toBe(1);
  const { lightRestarts, lightRaysSent } = host.lightStats!;
  come = true;
  const told: string[] = [];
  for (let i = 0; i < FRAMES && host.lightStats!.lightRounds < 3; i++) {
    show(i < 3);
    await new Promise(resolve => setTimeout(resolve, 0));
    const { lightRestarts: restarts, lightRounds: rounds } = host.lightStats!, line = `${restarts} restarts, ${rounds} rounds`;
    if (!told.at(-1)?.endsWith(line)) told.push(`${i}: ${line}`);
  }
  expect(host.lightStats!.lightRaysSent).toBeGreaterThan(lightRaysSent);
  expect(host.lightStats!.lightRestarts, told.join('; ')).toBeLessThanOrEqual(lightRestarts + 1);
  expect(host.lightStats!.lightRounds, 'a sky with a giant is marched in rounds').toBe(3);
  host.destroy();
}, 120000);
