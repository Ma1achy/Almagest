import { valueOf } from '../../../names/value';
import { expect, it } from 'vitest';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { simulated } from '../../../session/device';

it('splits a catalogue at the binding limit and draws only delivered rows, without replacing the marks', async () => {
  const { canvas, device, draw, write } = simulated();
  Object.assign(device.limits, { maxStorageBufferBindingSize: 96 });
  const host = valueOf(await FlatHost.create(device, canvas));
  const scene = new FlatScene(), frames = flightFrames(1);
  scene.space(frames.scene);
  const camera = defaultCamera(640, 360);
  host.webMarks.update({ spans: Uint32Array.of(1, 3, 2, 2), words: new Uint32Array(60), drawn: Uint32Array.of(1) }, scene.marks.stride);
  host.draw(scene, camera, frames);
  expect(draw.mock.calls).toEqual([[4,2], [4,1]]);
  write.mockClear();
  host.webMarks.update({ drawn: Uint32Array.of(1, 2) }, scene.marks.stride);
  host.draw(scene, camera, frames);
  expect(write).not.toHaveBeenCalled();
  expect(draw.mock.calls.slice(2)).toEqual([[4,2], [4,2], [4,1]]);
  host.destroy();
});
