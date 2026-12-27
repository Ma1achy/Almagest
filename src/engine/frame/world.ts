import { cameraFocalPx, cameraPlace } from '../../core/camera/state';
import { convert } from '../../core/camera/frames';
import { moment } from '../../universe/time/clock';
import { ask, choose, make } from '../level/choice';
import type { FrameReading, Limits, View, World } from '../world-level';
import type { FlatScene } from '../debug-picture/scene';
import type { Hosts } from '../hosts';

const rowBytes = (scene: FlatScene) => scene.groups.reduce((n, group) => n + group.allocatedBytes, 0);

export function makeFrame(world: World, view: View, limits: Limits, scene: FlatScene, look = false): FrameReading {
  const begin = performance.now();
  const time = moment(view.time);
  const clock = performance.now();
  const { address, camera, frames } = view;
  const at = cameraPlace(camera, frames);
  const eye = { address, camera, frames, time, at, sceneOffset: convert(at, frames.scene).offset, focalPx: cameraFocalPx(camera) };
  const seen = performance.now();
  const ms = { clock: clock - begin, eye: seen - clock, ask: 0, choose: 0, make: 0, place: 0, draw: 0, count: 0 };
  const reading: FrameReading = { eye, asked: 0, choices: [], chosen: {}, late: [], coming: 0, faults: [], over: 0, bytes: 0, hostBytes: 0, drawn: false, allocatedRowBytes: 0, ms };
  if (look) reading.made = [];
  const before = rowBytes(scene);
  const here = ask(world, reading, eye, world.roots);
  const asked = performance.now();
  const chosen = choose(world, reading, here, limits);
  const selected = performance.now();
  make(world, reading, chosen, scene);
  ms.ask = asked - seen;
  ms.choose = selected - asked;
  ms.make = performance.now() - selected;
  reading.allocatedRowBytes = rowBytes(scene) - before;
  for (const rows of scene.groups) reading.bytes += rows.bytes;
  return reading;
}

export function showFrame<F>(hosts: Pick<Hosts<F>, 'prepare' | 'draw' | 'readings'>, frame: F, reading?: FrameReading) {
  const begin = performance.now();
  hosts.prepare(frame);
  const placed = performance.now();
  const drawn = hosts.draw(frame);
  const submitted = performance.now();
  if (reading) {
    reading.drawn = drawn;
    reading.hostBytes = 0;
    for (const host of hosts.readings) reading.hostBytes += host.bytes;
    reading.ms.place = placed - begin;
    reading.ms.draw = submitted - placed;
    reading.ms.count = performance.now() - submitted;
  }
  return drawn;
}
