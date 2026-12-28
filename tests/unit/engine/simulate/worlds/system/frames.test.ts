import { describe, expect, it } from 'vitest';
import { cameraPlace, defaultCamera, flyBy, jumped, type CameraState } from '../../../../../../src/engine/render/camera/flight/state';
import { MILKY_WAY_KPC_PER_UNIT as K } from '../../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { radiance } from '../../../../../../src/core/physics/light/planck';
import { AU_M, limbDarkening, systemFrames, twoSuns, type BodyScene } from '../../../../../../src/engine/simulate/worlds/scene';
import type { Vector3 } from '../../../../../../src/core/physics/light/sunlight';
import { flightFrames } from '../../../../../../src/universe/time/scene-frames';
import { convert, convertVector } from '../../../../../../src/core/physics/frames/coordinates';
import { place, poses, sphere, unit } from '../../../../../body/poses';

const camera = (patch: Partial<CameraState>) => Object.assign(defaultCamera(3024, 1890), patch) as CameraState;
const F = (s: BodyScene) => flightFrames(K, systemFrames(s));

describe('a star system in a frame', () => {
  const s = twoSuns();
  it('flies in steps of a centimetre at 10 m', () => {
    const c = camera(poses(s, K).ground!), frames = F(s), w = sphere(s, 'world');
    const from = [...cameraPlace(c, frames).offset] as Vector3, up = from.map((x, i) => (x - w.position[i]!) / (w.radiusM + 10)) as Vector3;
    const side = [-up[1], up[0], 0].map(x => x / Math.hypot(up[0], up[1]) * .01) as Vector3;
    let last = from, worst = 0;
    for (let i = 0; i < 200; i++) {
      flyBy(c, convertVector(side, s.frame, frames.scene) as Vector3, frames);
      const to = cameraPlace(c, frames).offset as Vector3;
      worst = Math.max(worst, Math.hypot(...to.map((x, j) => x - last[j]! - side[j]!)));
      last = [...to];
    }
    expect(worst).toBeLessThan(1e-4);
    expect(Math.hypot(...last.map((x, j) => x - from[j]!))).toBeCloseTo(2, 3);
  });
});

describe('light from a temperature', () => {
  it('meets the Sun and a room', () => {
    expect(Math.PI * radiance(5772, 0.55) * (6.957e8 / AU_M) ** 2 * 3.631e-32 / 1.8e-12).toBeCloseTo(1, 0);
    expect(radiance(290, 10) * 3.631e-32 * 299792458 / 1e-10 * 1e-6 / 9.4).toBeGreaterThan(0.85);
    expect(limbDarkening(5772, 0.55)).toBeCloseTo(0.67, 2);
    expect(limbDarkening(5772, 10)).toBeCloseTo(0.23, 1);
  });
});

it('does not fly into a hill, and slows down before the ground and not before the sphere', () => {
  const s = twoSuns(), c = camera(poses(s, K).ground!), frames = F(s), solid = frames.solid!.find(x => x.height)!;
  const over = () => { const o = convert(cameraPlace(c, frames), solid.ground).offset, d = Math.hypot(...o); return d - solid.radius - solid.height!(o.map(x => x / d) as Vector3); };
  expect(over()).toBeCloseTo(10, 3);
  const down = unit([...convert(cameraPlace(c, frames), solid.ground).offset] as Vector3).map(x => -x) as Vector3, step = (m: number) => flyBy(c, convertVector(down.map(x => x * m) as Vector3, solid.ground, frames.scene), frames);
  step(4); expect(over()).toBeCloseTo(6, 3);
  step(50); expect(over()).toBeCloseTo(0.005, 4);
  const side = unit([-down[1], down[0], 0]);
  let least = Infinity;
  for (let i = 0; i < 100; i++) { flyBy(c, convertVector(side.map(x => x * 100) as Vector3, solid.ground, frames.scene), frames); least = Math.min(least, over()); }
  expect(least).toBeGreaterThan(0.0049);
});
it('tells a flight from a jump, on the ground and far out', () => {
  const s = twoSuns(), frames = F(s), w = sphere(s, 'world'), up = unit([0.4, 0.8, 0.1]);
  const land = frames.solid!.find(x => x.height)!.height!;
  const over = (h: number, dir: Vector3 = up, fov = 40) => camera(place(s, K, w.position.map((x, k) => x + dir[k]! * (w.radiusM + land(dir) + h)) as Vector3, unit([-0.8, 0.4, 0]), up, fov));
  for (const h of [10, 1e3, 1e6, 1e8]) {
    expect(jumped(over(h), over(h), frames)).toBe(false);
    expect(jumped(over(h), over(1.15 * h), frames)).toBe(false);
    expect(jumped(over(h), over(3 * h), frames)).toBe(true);
    expect(jumped(over(h), over(h, up, 100), frames)).toBe(true);
    expect(jumped(over(h), over(h, unit([-0.4, 0.8, 0.1])), frames)).toBe(true);
  }
});
