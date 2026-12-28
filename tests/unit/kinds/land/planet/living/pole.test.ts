import { expect, it } from 'vitest';
import { convertVector } from '../../../../../../src/core/physics/frames/coordinates';
import type { Vector3 } from '../../../../../../src/core/physics/light/sunlight';
import { livingScene } from '../../../../../../src/kinds/land/planet/living/example';
import { systemFrames, twoSuns } from '../../../../../../src/engine/simulate/worlds/scene';
import { steps } from '../../../../../../src/universe/time/clock';

it('a living planet turns about the pole its climate goes by: over a day the sun keeps its height over the equator', () => {
  for (const name of ['wet', 'thick', 'giant'] as const) {
    const high = [0, 5, 11, 17].map(h => {
      const s = livingScene(name); s.time = steps(3600 * h); const w = s.spheres.find(x => x.id === 'world')!, f = systemFrames(s).solid.find(x => x.frame.id.endsWith('/world'))!;
      const pole = convertVector([...w.spin!.pole] as Vector3, s.frame, f.ground), sun = convertVector(w.position.map((x, i) => s.spheres[0]!.position[i]! - x) as Vector3, s.frame, f.ground);
      expect(pole[2]!, name).toBeCloseTo(1, 9);
      const [a, b, c] = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vector3[]).map(v => convertVector(v, f.ground, s.frame));
      expect(a![0]! * (b![1]! * c![2]! - b![2]! * c![1]!) - a![1]! * (b![0]! * c![2]! - b![2]! * c![0]!) + a![2]! * (b![0]! * c![1]! - b![1]! * c![0]!)).toBeCloseTo(1, 9);
      return sun[2]! / Math.hypot(...sun);
    });
    for (const x of high) expect(x, name).toBeCloseTo(high[0]!, 9);
  }
});
it('the ground of a world without a climate keeps its axes', () => {
  const s = twoSuns(), f = systemFrames(s).solid.find(x => x.frame.id.endsWith('/world'))!;
  expect([...convertVector([0, 0, 1], f.ground, s.frame)].map(x => Math.round(x! * 1e9) / 1e9 + 0)).toEqual([0, 0, 1]);
});
