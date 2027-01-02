import { afterEach, expect, it, vi } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import type { FlatFrame } from '../../../../../src/engine/render/frame/hosts';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { ROWS_A_FRAME_BYTES } from '../../../../../src/engine/render/debug-picture/rows/places';
import { LIGHT_COMPUTE_PIPELINES } from '../../../../../src/engine/render/picture/screen.gpu';
import type { VolumeBlock } from '../../../../../src/engine/render/picture/volume-store';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { strictGpuDevice, type StrictBuffer } from './strict-device';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

// source: OURS, waves that take two frames to go over, an air whose next block is missing in two frames of three, and a planet that turns the eye with it
const SIDE = 32, FRAMES = 120, WAVES = 2 * ROWS_A_FRAME_BYTES / 16, TURN = 1e-5, HOOK = 40;

it('has in each of 120 frames of a running clock all that was in the first, while tables are on their way and blocks come late', async () => {
  const sim = strictGpuDevice(), host = valueOf(await FlatHost.create(sim.device, sim.canvas)), frames = flightFrames(1), scene = new FlatScene();
  scene.space(frames.scene);
  const camera = { ...defaultCamera(SIDE, SIDE), mode: 'fly' as const };
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, scene);
  const torn: number[] = [], bodies = [['sea', 'waves'], ['world', 'air']] as const;
  let laid = false, revision = 0;
  host.picture.add({ name: 'water', needs: ['scene'], bytes: 0, chipMs: null, prepare: () => true, draw: () => false, destroy() {}, get surfaceRevision() { return String(revision); },
    giveLight({ scene: { volumes } }: FlatFrame, picture) {
      for (const [address, key] of bodies) {
        const block = volumes.get(key);
        if (block) picture.add({ kind: 'custom-volume', address, frame: 0, emitterId: 0, hookId: HOOK, unitM: 1, least: [-1, -1, -1], edge: 2, params: [0, 0, 0, 0], blocks: [block] });
        else picture.comesLate(HOOK, { address, what: key, waitsFor: [key] });
      }
      return succeeded(undefined);
    },
    encodeSurfaceHits(_, { target, volumes }) {
      laid = !!volumes;
      if (!volumes) return succeeded(['its waves']);
      const first = 4 * volumes.first('waves'), waves = new Float32Array((volumes.buffer as unknown as StrictBuffer).data).subarray(first, first + 4 * WAVES);
      if (waves.some(value => value !== waves[0])) torn.push(revision);
      target.markWritten();
      return succeeded(undefined);
    },
    laying: () => ({ laid, draws: Number(laid), says: '' }),
  });
  host.lightMode = 'light';
  const show = (frame: number) => {
    revision = frame;
    const block = (key: string, vec4s: number): VolumeBlock => ({ key, revision: frame + 1, data: new Float32Array(4 * vec4s).fill(frame + 1) }), blocks = [block('waves', WAVES), ...frame > 0 && frame % 3 ? [] : [block('air', 16)]];
    scene.volumes.apply({ names: blocks.map(({ key }) => key), blocks });
    const turned = { ...camera, flyQuat: [0, Math.sin(frame * TURN / 2), 0, Math.cos(frame * TURN / 2)] as [number, number, number, number] };
    const now = { scene, camera: turned, frames, reading: { ...reading, selectionId: frame }, force: false };
    if (host.prepare(now)) host.draw(now);
  };
  show(0);
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), 60_000);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), 60_000);
  await vi.waitFor(() => { show(0); expect(host.holds()).toEqual(expect.arrayContaining(['laid water', 'volume sea', 'volume world'])); }, 60_000);
  host.watchHolds(true);
  for (let frame = 1; frame <= FRAMES; frame++) show(frame);
  expect(host.watchHolds(false)).toMatchObject({ frames: FRAMES, lacked: [] });
  expect(torn, 'frames whose waves were half of one moment and half of the next').toEqual([]);
  expect(reading.faults).toEqual([]);
  host.destroy();
}, 120_000);
