// The skies of cloud/many-suns over a coast here (src/engine/body/many-suns.ts): suns and moon stand where the old records had them, and the light is theirs.
import { describe, expect, it } from 'vitest';
import { OLD_SKIES } from '../../../../../src/engine/worlds/light/skies';
import { halfWidth, skyOver } from '../../../../../src/kinds/planet/land/coast-sky';
import { systemOf } from '../../../../../src/kinds/planet/living/scenes';

const unit = (v: number[]) => { const l = Math.hypot(...v); return v.map(x => x / l); }, dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!, DEG = 180 / Math.PI;
describe.each(Object.entries(OLD_SKIES))('%s', (id, s) => {
  const v = skyOver(id, s), eye = v.look!.eye, world = v.spheres.find(x => x.id === 'world')!, up = unit(eye.map((x, i) => x - world.position[i]!)), way = (x: { position: readonly number[] }) => unit(x.position.map((p, i) => p - eye[i]!));
  it('has the old heights and the old camera', () => {
    s.suns.forEach(([el, , , light], k) => { const sun = v.spheres[k]!; expect(Math.asin(dot(way(sun), up)) * DEG).toBeCloseTo(el, 6); const far = Math.hypot(...sun.position.map((p, i) => p - eye[i]!)); expect((sun.radiusM / far) ** 2 * (sun.temperatureK / 5772) ** 4 / (6.957e8 / 1.495978707e11) ** 2).toBeCloseTo(light, 1); });
    expect(Math.asin(dot(unit([...v.look!.fwd]), up)) * DEG).toBeCloseTo(s.pitch, 6); expect(Math.hypot(...eye.map((x, i) => x - world.position[i]!)) - world.radiusM).toBeCloseTo(300, 0);
    // To the right is to the right in the picture.
    const right = [v.look!.fwd[1]! * up[2]! - v.look!.fwd[2]! * up[1]!, v.look!.fwd[2]! * up[0]! - v.look!.fwd[0]! * up[2]!, v.look!.fwd[0]! * up[1]! - v.look!.fwd[1]! * up[0]!]; expect(Math.sign(Math.round(1e6 * dot(way(v.spheres[0]!), right)))).toBe(Math.sign(s.suns[0]![1]) || 0);
  });
  if ('moon' in s) it('has its moon before the sun, as wide as it was', () => {
    const [size, r, u] = s.moon, moon = v.spheres.find(x => x.id === 'moon')!, half = halfWidth(5772, 1), off = Math.acos(Math.min(1, dot(way(moon), way(v.spheres[0]!)))); expect(off / half).toBeCloseTo(Math.hypot(r, u), 1); expect(moon.radiusM / 3.8e8 / half).toBeCloseTo(size, 3);
  });
  it('opens by its name', () => { expect(systemOf(id)?.look).toBeTruthy(); });
});
