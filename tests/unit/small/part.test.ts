import { describe, expect, it } from 'vitest';
import { cameraFocalPx, cameraPlace, cameraRotationMatrix, defaultCamera, flyBy, ride, stepFlyCamera, type CameraState } from '../../../src/core/camera';
import { convert, convertVector } from '../../../src/core/frames';
import { pageBands } from '../../../src/engine/body/page-bands';
import { PageRows, SmallRows, CrowdRows, SandRows, HideRows, toned } from '../../../src/engine/body/small';
import { systemFrames } from '../../../src/engine/body/scene';
import { MILKY_WAY_KPC_PER_UNIT } from '../../../src/makers/galaxy/milky-way';
import { flightFrames } from '../../../src/universe/scene-frames';
import { LADDERS, aimAt } from '../../../src/kinds/small/ladder';
import { LEAF_HIGH_M } from '../../../src/kinds/small/scene-thing';
import { cameraAt, halfOf } from '../../../src/kinds/small/scene-view';
import { smallScene } from '../../../src/session/small-world';
import { SMALL_SCENES } from '../../../src/kinds/small/scene-list';
import { frameOf } from '../../../src/kinds/small/scene-frame';
import { onSheet } from '../../../src/kinds/small/thing';
import { poseAt } from '../../../src/kinds/small/way';
import { moved, smallNow, told } from '../../../src/ui/small';
import { EYE_WAVELENGTHS_UM } from '../../../src/makers/galaxy/physics/cones';
import smallWgsl from '../../../src/engine/body/shaders/small.wgsl?raw';
import cellWgsl from '../../../src/kinds/small/cell.wgsl?raw';
import sandWgsl from '../../../src/kinds/small/sand.wgsl?raw';
import hideWgsl from '../../../src/kinds/small/hide.wgsl?raw';

const scene = smallScene(SMALL_SCENES[0]!); for (const b of scene.spheres) { delete b.land; delete b.planet; }
const frames = flightFrames(MILKY_WAY_KPC_PER_UNIT, systemFrames(scene)), frame = frameOf(scene, frames, scene.small![0]!), W = 640, H = 480, FOV = 30;
const at = (field: number, off?: [number, number]): CameraState => Object.assign(defaultCamera(W, H), cameraAt(poseAt(LADDERS.leaf, field, halfOf(W, H, FOV), off), frame, frames), { width: W, height: H, fovYDeg: FOV, focalLength_mm: undefined });
describe('a leaf in a star system', () => {
  it('keeps the eye\'s place to a hair of a nucleus, on a planet in a galaxy', () => {
    for (const field of [0.115, 1e-6, 1.7e-14]) {
      const c = at(field), n = smallNow(scene, c, frames)!; expect(Math.abs(n.field / field - 1)).toBeLessThan(1e-9);
      const a = aimAt(LADDERS.leaf, field); expect(Math.hypot(n.at[0] - a.x, n.at[1] - a.y) / field).toBeLessThan(1e-6);
      expect(Math.abs(cameraFocalPx(c) - H / 2 / Math.tan(FOV * Math.PI / 360))).toBeLessThan(1e-6);
    }
    // The picture is not mirrored: the sheet's x goes to the right, its y up, and the camera's axes are a turn.
    const r = cameraRotationMatrix(at(0.115)), row = (k: number) => onSheet(convertVector([r[k]!, r[k + 1]!, r[k + 2]!], frames.scene, frame)).map(x => x * 1); expect(row(0)[0]).toBeGreaterThan(0); expect(row(3)[1]).toBeLessThan(0); expect(row(6)[2]).toBeGreaterThan(0);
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
it('writes its rows as the shaders read them', () => {
  const fields = (text: string, name: string) => { const body = new RegExp(`struct ${name} \\{([\\s\\S]*?)\\n\\}`).exec(text)![1]!.replace(/\/\/.*$/gm, ''); let n = 0; for (const [, t] of body.matchAll(/:\s*(vec4f|vec3f|vec3u|vec2f|vec2u|f32|u32)/g)) n += t!.startsWith('vec') ? Number(t![3]) : 1; return n; };
  expect(fields(smallWgsl, 'SmallPage')).toBe(4 * PageRows.rows); expect(fields(smallWgsl, 'Small')).toBe(4 * SmallRows.rows); expect(fields(cellWgsl, 'Crowd')).toBe(4 * CrowdRows.rows); expect(fields(sandWgsl, 'Sand')).toBe(4 * SandRows.rows); expect(fields(hideWgsl, 'Hide')).toBe(4 * HideRows.rows);
});
it('gives overlapping bands the colour of the page, white as white', () => {
  const one = (ums: number[]) => pageBands({ channels: ums.map(u => [[u, 1] as [number, number]]), z: 0 }), bell = (at: number, w: number) => Array.from({ length: 61 }, (_, i) => { const u = 0.4 + i * 0.005; return [u, Math.exp(-(((u - at) / w) ** 2))] as [number, number]; });
  one([0.61, 0.55, 0.465]).forEach((r, i) => r.forEach((x, j) => expect(x).toBeCloseTo(Number(i === j), 9)));
  const eye = pageBands({ channels: [bell(0.565, 0.055), bell(0.54, 0.05), bell(0.445, 0.03)], z: 0 }); for (const r of eye) { expect(r.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9); for (const x of r) expect(x).toBeGreaterThanOrEqual(0); }
  const cones = one([...EYE_WAVELENGTHS_UM]); expect(cones.map(r => r.map(x => Math.round(x * 100) / 100))).toEqual([[0.31, 0.64, 0.05], [0.16, 0.76, 0.09], [0.02, 0.11, 0.87]].map(r => r)); for (const r of cones) expect(r[0]! + r[1]! + r[2]!).toBeCloseTo(1, 12);
  expect(eye[0]![0]).toBeGreaterThan(eye[1]![0]!); expect(one([1e4, 2e4, 3e4])).toEqual([[1, 0, 0], [1, 0, 0], [1, 0, 0]]);
});
it('brings two key pages to one tone, whole at either end', () => {
  const page = (m: number, s: number, m2: number, s2: number) => [m, m, m, s, s, s, m2, m2, m2, s2, s2, s2], [g0, s0] = toned(page(90, 30, 100, 20), page(120, 25, 0, 0), 0), [, , g1, s1] = toned(page(90, 30, 100, 20), page(120, 25, 0, 0), 1);
  expect(g0[0]).toBeCloseTo(1, 12); expect(s0[0]).toBeCloseTo(0, 12); expect(g1[0]).toBeCloseTo(1, 12); expect(s1[0]).toBeCloseTo(0, 12);
});
