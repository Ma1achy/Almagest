import { positionAt, type Frame, type Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { ask, choose, make } from '../../../../../src/engine/render/level/choice';
import type { Eye, FrameReading, World } from '../../../../../src/engine/render/level/world';

export function makeTestEye(bodyFrame: Frame, eyeOffsetM: Vec3, time: bigint): Eye {
  return {
    address: bodyFrame.id,
    time,
    camera: { ...defaultCamera(1280, 720), fovYDeg: 60 },
    frames: { scene: bodyFrame, known: bodyFrame.parent ? [bodyFrame.parent, bodyFrame] : [bodyFrame] },
    at: positionAt(bodyFrame, eyeOffsetM),
    sceneOffset: [0, 0, 0],
    focalPx: 900,
  };
}

export function emptyReading(eye: Eye): FrameReading {
  return {
    eye,
    asked: 0,
    choices: [],
    chosen: {},
    late: [], coming: 0,
    faults: [],
    over: 0,
    bytes: 0,
    hostBytes: 0,
    drawn: false,
    allocatedRowBytes: 0,
    ms: { clock: 0, eye: 0, ask: 0, choose: 0, make: 0, place: 0, draw: 0, count: 0 },
  };
}

export function sampleLevels(world: World, eye: Eye, budget: number) {
  const reading = emptyReading(eye);
  const scene = new FlatScene();
  const roots = ask(world, reading, { address: 'root' }, world.roots);
  const chosen = choose(world, reading, roots, { errorPx: 4, budget });
  make(world, reading, chosen, scene);
  return { reading, scene };
}
