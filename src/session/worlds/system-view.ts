import { convert, type Frame } from '../../core/physics/frames/coordinates';
import type { Eye } from '../../engine/render/level/world';
import { systemFrames } from '../../engine/simulate/worlds/scene';
import type { StarSystem } from '../../universe/systems/record';
import { datedScene, type SystemDate } from '../star-systems/births/dated';
import { placed } from '../star-systems/scene';
import type { BodyLand } from '../star-systems/lands';
import type { BodyOval } from '../star-systems/ovals';

export function systemView(record: StarSystem, frame: Frame, eye: Eye, date?: SystemDate, oval?: BodyOval, lands?: BodyLand) {
  const eyeM = convert(eye.at, frame).offset;
  const scene = date ? datedScene(date, frame, eyeM, eye.focalPx, record, oval, lands) : placed(record, frame, eye.time, eyeM, undefined, undefined,
    { focalPx: eye.focalPx, before: [], all: true });
  return { scene, frames: { scene: eye.frames.scene, known: systemFrames(scene).known } };
}
