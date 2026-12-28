import { describe, expect, it } from 'vitest';
import { cameraFocalPx, defaultCamera, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { convertVector } from '../../../../../src/core/physics/frames/coordinates';
import { systemFrames, twoSuns } from '../../../../../src/engine/simulate/worlds/scene';
import { asPoint } from '../../../../../src/engine/run/level/choose';
import { FramesNow } from '../../../../../src/engine/render/camera/flight/frames-now';
import { seen, type Seen } from '../../../../../src/engine/run/things/items';
import type { AnyKind, Cell } from '../../../../../src/engine/run/things/kind';
import type { Item } from '../../../../../src/makers/shared/records/things';
import { standing } from '../../../../../src/core/physics/frames/stand';
import { Things } from '../../../../../src/engine/run/things/index';
import { greyBall, template } from '../../../../../src/kinds/shared/template/index';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { place } from '../../../../body/poses';

function lone(dist: number, kind: AnyKind = template) {
  const scene = twoSuns(), frames = flightFrames(10, systemFrames(scene)), world = scene.spheres[2]!, ground = frames.solid![0]!.ground, up = [0.6, 0, 0.8] as const, R = world.radiusM + 100;
  const cell: Cell = { frame: ground.id, level: 0, at: [0, 0, 0] },
    ball: Item<ReturnType<typeof greyBall>> = { n: 0, place: { frame: ground.id, offset: [up[0] * R, 0, up[2] * R], turn: standing(up, .4) }, data: greyBall(1) };
  const eyeG = [up[0] * R, -dist, up[2] * R] as [number, number, number],
    out = convertVector([0, 1, 0], ground, scene.frame),
    upS = convertVector([...up], ground, scene.frame),
    rel = convertVector(eyeG, ground, scene.frame),
    eye = rel.map((x, i) => x + world.position[i]!) as [number, number, number];
  const camera = { ...defaultCamera(640, 400), focalLength_mm: undefined, ...place(scene, 10, eye, out as never, upS as never, 40) } as CameraState;
  const x = new Things(); x.index.put(cell, kind, [ball]);
  return { focal: cameraFocalPx(camera), it: seen([...x.index.all()][0]!, new FramesNow(camera, frames))! };
}

describe('which things are points', () => {
  it('the mesh and the point share a thing without a step, from three pixels of radius to one and a half', () => {
    const { it: x, focal } = lone(100), at = (px: number): Seen => ({ ...x, at: [0, 0, -x.entry.reachM * focal / px], originM: x.entry.reachM * focal / px });
    expect([asPoint(at(3.01), focal), asPoint(at(3), focal), asPoint(at(1.5), focal), asPoint(at(.01), focal)]).toEqual([0, 0, 1, 1]);
    let last = 0;
    for (let px = 3; px > 1.5; px -= .01) { const a = asPoint(at(px), focal);
    expect(a).toBeGreaterThanOrEqual(last);
    expect(a - last).toBeLessThan(.012);
    last = a; }
  });
});
