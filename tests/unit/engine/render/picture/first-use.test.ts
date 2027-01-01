import { afterEach, expect, it, vi } from 'vitest';
import { cameraFocalPx, defaultCamera, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { FramesNow } from '../../../../../src/engine/render/camera/flight/frames-now';
import { bodiesOnTheWay } from '../../../../../src/engine/render/level/bodies-in-sight';
import { LightScreen, openScreen } from '../../../../../src/engine/render/picture/screen.gpu';
import { airPart } from '../../../../../src/engine/render/volume/air/part';
import type { BodyScene } from '../../../../../src/engine/simulate/worlds/scene';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { strictGpuDevice } from './strict-device';

afterEach(() => { vi.restoreAllMocks(); });

async function opened(architecture?: string) {
  const sim = strictGpuDevice();
  if (architecture) Object.defineProperty(sim.device, 'adapterInfo', { value: { architecture } });
  let done = 0;
  const waits: (() => void)[] = [];
  vi.spyOn(sim.device.queue, 'onSubmittedWorkDone').mockImplementation(() => new Promise(go => { waits.push(() => { done++; go(undefined); }); }));
  const uses = () => sim.dispatches.map(({ label }) => label);
  return { sim, waits, uses, done: () => done };
}

it('uses the large pipelines once before the light picture opens, and waits for it', async () => {
  const { sim, waits, uses } = await opened('metal-3');
  let screen: LightScreen | undefined;
  const opening = openScreen(sim.device, 'bgra8unorm').then(made => screen = valueOf(made));
  await vi.waitFor(() => expect(waits).toHaveLength(1), 60_000);
  expect(uses()).toEqual(['Compose light tiles', 'Resolve light radiance', 'Show new hits']);
  expect(screen).toBeUndefined();
  waits.shift()!();
  let woken = 0;
  (await opening).syncBodies([airPart.steamy], [{ hookId: airPart.hookId, frame: 1 }], [], () => { woken++; });
  await vi.waitFor(() => expect(waits).toHaveLength(1), 60_000);
  expect(uses().at(-1)).toBe('Compose body space');
  expect(woken).toBe(0);
  waits.shift()!();
  await vi.waitFor(() => expect(woken).toBe(1));
  screen!.destroy();
}, 120_000);

it('uses nothing before its time where a processor draws', async () => {
  const { sim, uses, waits } = await opened('swiftshader');
  valueOf(await openScreen(sim.device, 'bgra8unorm')).destroy();
  expect([uses().length, waits.length]).toEqual([0, 0]);
}, 120_000);

it('expects a body that the eye is on its way to before it is in sight', () => {
  const frames = flightFrames(1), camera = { ...defaultCamera(320, 240), mode: 'fly' as const }, frame = frames.scene, { eye } = new FramesNow(camera, frames).in(frame.id)!, reach = cameraFocalPx(camera);
  const far = { id: 'far', position: [eye[0] + reach, eye[1], eye[2]], radiusM: 1, temperatureK: 100 };
  const scene = { frame, time: 0n, detailed: 0, spheres: [far] } as unknown as BodyScene, near: CameraState = { ...camera, fovYDeg: 20 };
  expect(bodiesOnTheWay(scene, [{ camera, frames }])).toHaveLength(0);
  expect(bodiesOnTheWay(scene, [{ camera, frames }, { camera: near, frames }])).toHaveLength(1);
});
