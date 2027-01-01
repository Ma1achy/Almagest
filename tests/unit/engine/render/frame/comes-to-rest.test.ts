import { afterEach, expect, it, vi } from 'vitest';
import { childFrame } from '../../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../../src/core/result';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import type { FlatFrame } from '../../../../../src/engine/render/frame/hosts';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import type { Lease } from '../../../../../src/engine/render/gpu/context.gpu';
import { PictureMatter } from '../../../../../src/engine/render/matter/surface/binding.gpu';
import { openThings, type LightAt } from '../../../../../src/engine/render/things/host.gpu';
import { ARRIVES_S } from '../../../../../src/engine/run/level/passing';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { mockGpuDevice } from '../../../helpers/gpu';
import { valueOf } from '../../../names/value';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

// source: OURS, a page that draws only when it is asked to, sixty times a second, with a standing eye and a standing clock
const FRAME_MS = 1000 / 60, FEW_FRAMES = 6;

// source: OURS, a pass that takes every call and does nothing
const pass = new Proxy({}, { get: () => () => undefined }) as GPURenderPassEncoder;

async function page() {
  const { device, canvas, encoder } = mockGpuDevice();
  Object.assign(encoder, { beginRenderPass: () => pass, beginComputePass: () => pass, clearBuffer() {} });
  Object.assign(device.limits, { minUniformBufferOffsetAlignment: 256 });
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, QUERY_RESOLVE: 8, MAP_READ: 16, UNIFORM: 32, INDIRECT: 64, INDEX: 128, VERTEX: 256 });
  let nowMs = 1000, asked = true;
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  const host = valueOf(await FlatHost.create(device, canvas));
  host.matter = new PictureMatter(device);
  host.onPicture = host.onStir = () => { asked = true; };
  const turn = async (frame: FlatFrame) => {
    nowMs += FRAME_MS;
    asked = false;
    if (host.prepare(frame)) host.draw(frame);
    await new Promise(done => setImmediate(done));
  };
  return { device, host, turn, async rests(frame: FlatFrame, mostFrames: number) {
    let frames = 0;
    for (asked = true; asked && frames < mostFrames; frames++) await turn(frame);
    return { frames, rested: !asked };
  }, async drawnAnew(frame: FlatFrame) { for (let i = 0; i < 2 * ARRIVES_S * 1000 / FRAME_MS; i++) { host.redraw(); await turn({ ...frame, force: true }); } } };
}

it('brings the levels of a thing to their end although the eye and the clock stand, and asks for no frame after that', async () => {
  const { device, host, turn, rests, drawnAnew } = await page(), frames = flightFrames(1), system = '10/273/448/247/0>11/0/0/0/39';
  const ground = childFrame(frames.scene, { id: system + '/A1/ground', kind: 'body', unitPc: 1e-16 }), scene = new FlatScene(), camera = defaultCamera(64, 48);
  for (const frame of [frames.scene, ground]) scene.space(frame);
  const daylight = succeeded({ radiusM: 1e6, scaleM: 1e4, angles: 0, lamps: [], occluders: [] });
  const things = await openThings({ device } as unknown as Lease, (async () => succeeded({ daylight: () => daylight })) as unknown as LightAt, async () => succeeded(''));
  host.picture.add(things);
  const see = (errorPx: number, items: readonly object[]) => scene.solids.apply({ programs: [{ id: 'herb', source: 'herb' }], materials: [],
    forms: [[0, { program: 0, slot: 0, levels: [{ level: 0, errorM: 0, needs: [], corners: 3 }] }]], meshes: [], items, gone: { meshes: [], items: [] }, view: { errorPx, leastPx: 1 } } as never);
  see(1, [{ key: 'herb', frame: ground.id, at: [0, 0, 1e6], radiusM: 1, words: new Uint32Array(4), placed: new Float32Array(32) }]);
  const known = { scene: frames.scene, known: [frames.scene, ground] };
  const reading = makeFrame({ roots: [], levels: {} }, { frames: known, camera, address: frames.scene.id, time: 0n } as never, { budget: 1, errorPx: 1 }, scene);
  const answer = (selectionId: number) => ({ reading: { ...reading, selectionId }, camera, frames: known, scene, force: false }) as FlatFrame, first = answer(1);
  for (let i = 0; i < 60; i++) { host.onPicture!(); await turn(i < 30 ? answer(-i) : first); }
  expect(things.surfaceRevision, 'the things are in the picture').toBeTruthy();
  see(1.8, []);
  const second = answer(2), { rested } = await rests(second, Math.ceil(ARRIVES_S * 1000 / FRAME_MS) + FEW_FRAMES), stood = things.surfaceRevision;
  expect(rested).toBe(true);
  expect(stood?.split('/')[1], 'the error that is allowed has come to what was asked').toBe('1.8');
  await drawnAnew(second);
  expect(stood, 'what the page rested with is what it shows for ever').toBe(things.surfaceRevision);
  host.destroy();
});
