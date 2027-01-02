import { describe, expect, it } from 'vitest';
import { cameraFocalPx, cameraPlace, cameraRotationMatrix, defaultCamera, flyBy, ride, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { stepFlyCamera } from '../../../../../src/engine/render/camera/flight/steering';
import { convert, convertVector } from '../../../../../src/core/physics/frames/coordinates';
import { systemFrames } from '../../../../../src/engine/simulate/worlds/scene';
import { MILKY_WAY_KPC_PER_UNIT } from '../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { livingScene } from '../../../../../src/kinds/land/planet/living/example';
import { LADDERS, aimAt } from '../../../../../src/makers/shared/small/ladder';
import { LEAF_HIGH_M, thingAt } from '../../../../../src/kinds/life/microscopic/view/object';
import { cameraAt, halfOf } from '../../../../../src/kinds/life/microscopic/view/camera';
import { SMALL_SCENES } from '../../../../../src/kinds/life/microscopic/view/scene-list';
import { frameOf } from '../../../../../src/kinds/life/microscopic/view/scene-frame';
import { onSheet } from '../../../../../src/makers/shared/small/thing';
import { poseAt } from '../../../../../src/kinds/life/microscopic/way';
import { moved, smallNow, told } from '../../../../../src/ui/small';

const scene = { ...livingScene('wet'), small: [thingAt(SMALL_SCENES[0]!.thing)] }; for (const b of scene.spheres) { delete b.land; delete b.planet; }
const frames = flightFrames(MILKY_WAY_KPC_PER_UNIT, systemFrames(scene)), frame = frameOf(scene, frames, scene.small![0]!), W = 640, H = 480, FOV = 30;
const at = (field: number, off?: [number, number]): CameraState => Object.assign(defaultCamera(W, H), cameraAt(poseAt(LADDERS.leaf, field, halfOf(W, H, FOV), off), frame, frames), { width: W, height: H, fovYDeg: FOV, focalLength_mm: undefined });
describe('a leaf in a star system', () => {
  it('keeps the eye\'s place to a hair of a nucleus, on a planet in a galaxy', () => {
    for (const field of [0.115, 1e-6, 1.7e-14]) {
      const c = at(field), n = smallNow(scene, c, frames)!; expect(Math.abs(n.field / field - 1)).toBeLessThan(1e-9);
      const a = aimAt(LADDERS.leaf, field); expect(Math.hypot(n.at[0] - a.x, n.at[1] - a.y) / field).toBeLessThan(1e-6);
      expect(Math.abs(cameraFocalPx(c) - H / 2 / Math.tan(FOV * Math.PI / 360))).toBeLessThan(1e-6);
    }
    const r = cameraRotationMatrix(at(0.115)), row = (k: number) => onSheet(convertVector([r[k]!, r[k + 1]!, r[k + 2]!], frames.scene, frame)).map(x => x * 1); expect(row(0)[0]).toBeLessThan(0); expect(row(3)[1]).toBeLessThan(0); expect(row(6)[2]).toBeGreaterThan(0);
  });
  it('stands upright over the land, before a low sun', () => {
    const s = scene.spheres, w = s.find(b => b.id === 'world')!, ground = frames.solid!.find(x => x.frame.id.endsWith('/world'))!, eye = convert(cameraPlace(at(0.115), frames), ground.ground).offset, up = Math.hypot(...eye) - w.radiusM; expect(up).toBeGreaterThan(LEAF_HIGH_M - 0.2); expect(up).toBeLessThan(LEAF_HIGH_M + 0.3);
    const sun = convertVector(s[0]!.position.map((x, i) => x - w.position[i]!) as [number, number, number], scene.frame, frame), l = Math.hypot(...sun), v = onSheet(sun).map(x => x / l); expect(v[2]).toBeLessThan(-0.9);
  });
  it('lets one fly to it and never through it, slower the nearer', () => {
    const c = at(1e-6); c.flySpeed = 1.8; const z = () => -convert(cameraPlace(c, frames), frame).offset[2]; let last = z(); expect(last).toBeGreaterThan(0);
    for (let i = 0; i < 400; i++) { stepFlyCamera(c, { forward: 1, right: 0, up: 0, roll: 0, yawDeltaRad: 0, pitchDeltaRad: 0 }, 0.03, undefined, frames); expect(z()).toBeGreaterThan(0); expect(z()).toBeLessThanOrEqual(last * 1.0001); last = z(); }
    expect(last).toBeLessThan(1e-12);
    const r = cameraRotationMatrix(c); flyBy(c, [-r[6]! * 1e-27, -r[7]! * 1e-27, -r[8]! * 1e-27], frames); expect(z()).toBeGreaterThan(0);
  });
  it('goes up with the leaf when the height of the land becomes known', () => {
    const c = at(1e-9), higher = { ...scene, small: scene.small!.map(t => ({ ...t, aboveM: t.aboveM + 52 })) }, then = flightFrames(MILKY_WAY_KPC_PER_UNIT, systemFrames(higher)), ground = (f: typeof frames) => { const o = convert(cameraPlace(c, f), f.solid!.find(x => x.frame.id.endsWith('/world'))!.ground).offset; return Math.hypot(...o); }, was = ground(frames);
    ride(c, then); const n = smallNow(higher, c, then)!; expect(Math.abs(n.field / 1e-9 - 1)).toBeLessThan(1e-9); expect(ground(then) - was).toBeCloseTo(52, 3); expect(cameraPlace(c, then).frame).toBe(then.known.find(f => f.id === frame.id));
  });
  it('zooms along the way: from the whole leaf to the nucleus and back, the same place again', () => {
    let c = at(0.115); const go = (k: number) => { const n = smallNow(scene, c, frames)!; c = Object.assign(at(0.115), cameraAt(moved(n, 0, 0, k), frame, frames)); }, field = () => smallNow(scene, c, frames)!.field;
    for (let i = 0; i < 300; i++) go(0.9); expect(field()).toBeCloseTo(LADDERS.leaf.least, 16); const n = smallNow(scene, c, frames)!; expect(Math.hypot(...n.at)).toBeLessThan(1e-15); expect(told(n).what).toContain('nucleus');
    while (field() < 0.1) go(1.1); const m = smallNow(scene, c, frames)!, a = aimAt(LADDERS.leaf, m.field); expect(Math.hypot(m.at[0] - a.x, m.at[1] - a.y) / m.field).toBeLessThan(1e-3); expect(told(m).what).toBe('A leaf against a low sun');
  });
});
