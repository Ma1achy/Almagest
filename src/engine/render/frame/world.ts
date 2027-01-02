import { withBodyLight } from '../volume/scene/bodies';
import { gatherSoil } from './soil';
import { profileMs } from '../../../core/tape/profile';
import { cameraFocalPx, cameraPlace } from '../camera/flight/state';
import { convert } from '../../../core/physics/frames/coordinates';
import { moment } from '../../../universe/time/clock';
import { ask, choose, make, pieceTold } from '../level/choice';
import type { FrameReading, Limits, View, World } from '../level/world';
import type { BareEnds } from '../debug-picture/draws';
import type { FlatScene } from '../debug-picture/scene';

const rowBytes = (scene: FlatScene) => scene.soil.allocatedBytes + scene.groups.reduce((n, group) => n + group.allocatedBytes, 0);

export function makeFrame(world: World, view: View, limits: Limits, scene: FlatScene, look = false): FrameReading & BareEnds {
  const begin = profileMs();
  const time = moment(view.time);
  const clock = profileMs();
  const { address, camera, frames } = view;
  const at = cameraPlace(camera, frames);
  const eye = { seed: view.seed, passing: view.passing, address, camera, frames, time, at, sceneOffset: convert(at, frames.scene).offset, focalPx: cameraFocalPx(camera) };
  const seen = profileMs();
  const ms = { clock: clock - begin, eye: seen - clock, ask: 0, choose: 0, make: 0, place: 0, draw: 0, count: 0 };
  const bareEnds: number[] = [];
  const reading: FrameReading & BareEnds = { eye, bareEnds, asked: 0, choices: [], chosen: {}, reached: {}, late: [], coming: 0, faults: [], over: 0, bytes: 0, hostBytes: 0, drawn: false, allocatedRowBytes: 0, ms };
  if (look) reading.made = [];
  if (scene.markCollection?.rows.length) Object.assign(reading, { markOverlays: scene.markCollection.rows });
  const before = rowBytes(scene);
  const here = ask(world, reading, eye, world.roots);
  const asked = profileMs();
  const chosen = choose(world, reading, here, limits);
  const selected = profileMs();
  make(withBodyLight(world), reading, chosen, scene);
  const made = profileMs();
  if (reading.made) gatherSoil(reading, scene);
  pieceTold(reading, 'soil gathered', made);
  ms.ask = asked - seen;
  ms.choose = selected - asked;
  ms.make = profileMs() - selected;
  reading.allocatedRowBytes = rowBytes(scene) - before;
  for (const rows of scene.groups) { reading.bytes += rows.bytes; bareEnds.push(rows.count); }
  return reading;
}
