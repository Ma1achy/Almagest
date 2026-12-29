// The two pictures from space of cloud/cinematic-light: the ringed giant's crescent and the sunrise from orbit open by name, with their old camera, light and film.
import { expect, it } from 'vitest';
import { systemOf } from '../../../src/photometric/body/living/scenes';
import type { V3 } from '../../../src/ui/travel';
import { rig } from './rig';

it('ring-crescent: ball, pole and moons stand in the picture where the old program put them', () => {
  const { engine, session } = rig(); engine.loadScene('ring-crescent'); const w = engine.sphere('world')!, at = (p: V3) => engine.project([0, 1, 2].map(i => w.position[i]! + p[i]! * w.radiusM) as unknown as V3)!; expect(session.camera.fovYDeg).toBeCloseTo(21.63, 1);
  // space.py's own frame, 1600 by 1000: its axes turned to the scene's by the sign of the second. The rig's picture is 1440 by 900.
  for (const [p, x, y] of PLACES) { const q = at(p); expect(q[0], String(p)).toBeCloseTo(.9 * x, 0); expect(q[1], String(p)).toBeCloseTo(.9 * y, 0); }
  expect(engine.system!.film).toBe('cinematic-space'); expect(engine.system!.spheres.map(s => s.id)).toEqual(['sun a', 'world', 'moon a', 'moon b']);
});
const PLACES: readonly (readonly [V3, number, number])[] = [[[0, 0, 0], 712.9, 514.63], [[0, 0, 1], 610.46, 182.86], [[3.487643, 1.854413, 0], 1922.91, 313.96], [[-3.033208, -0.534836, 0], 101.63, 657.02]];
it('orbit-sunrise: the sun stands 17 degrees up and a little to the right of the look, over the edge of the world', () => {
  const s = systemOf('orbit-sunrise')!, l = s.look!, sun = s.spheres.find(x => x.id === 'sun a')!, d = [0, 1, 2].map(i => sun.position[i]! - l.eye[i]!), n = Math.hypot(...d), dot = (a: readonly number[], b: readonly number[]) => a.reduce((t, x, i) => t + x * b[i]!, 0), w = s.spheres.find(x => x.id === 'world')!;
  expect(s.film).toBe('cinematic-space'); expect(Math.asin(dot(d, l.up) / n) * 180 / Math.PI).toBeCloseTo(17.38, 1); const out = l.eye.map((x, i) => x - w.position[i]!), r = Math.hypot(...out); expect((r - w.radiusM) / 1e3).toBeCloseTo(380, 0); expect(Math.asin(dot(d, out) / n / r) * 180 / Math.PI).toBeCloseTo(-6, 1);
});
