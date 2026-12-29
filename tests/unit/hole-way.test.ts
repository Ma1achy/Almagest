/** Which way the gas round a black hole turns: the study's pictures (cloud/disc-volume-4, thin-v30) have it coming toward the eye on the left, seen from over the pole. */
import { expect, it } from 'vitest';
import { eyeOf } from '../../src/photometric/body/hole/layer';
import { fedHole } from '../../src/photometric/body/scene';
import { placed, systemFrame } from '../../src/photometric/body/system';
import { holeSystem } from '../../src/universe/systems/hole';
import { sceneFrame } from '../../src/photometric/scene/frames';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/photometric/milky-way';
import { PLACES } from '../../src/ui/places';
type V3 = [number, number, number];
const det = (a: readonly number[]) => a[0]! * (a[4]! * a[8]! - a[5]! * a[7]!) - a[1]! * (a[3]! * a[8]! - a[5]! * a[6]!) + a[2]! * (a[3]! * a[7]! - a[4]! * a[6]!);
const dot = (a: readonly number[], b: readonly number[]) => a.reduce((t, x, i) => t + x * b[i]!, 0), cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (v: V3): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; };
/** On the picture, from 30 degrees over the pole's side: +1 when the gas on the right comes toward the eye. The view's rows are right, down, back, and a proper turn from the scene's. */
function rightComes(axes: readonly number[]): number {
  const rows = [0, 1, 2].map(i => axes.slice(3 * i, 3 * i + 3) as V3), pole = rows[2]!, side = rows[0]!, back = unit([0, 1, 2].map(i => side[i]! * Math.cos(Math.PI / 6) + pole[i]! * .5) as V3);
  const down = unit([0, 1, 2].map(i => -(pole[i]! - dot(pole, back) * back[i]!)) as V3), right = cross(down, back), view = (v: V3): V3 => [dot(v, right), dot(v, down), dot(v, back)];
  const e = eyeOf([0, 0, -75], rows.map(view), 1), at = e.right, way = cross([0, 0, 1], at); return Math.sign(dot(way, e.eye));
}
it('has the gas come toward the eye on the left, alone and in a system', () => {
  const alone = fedHole().spheres[0]!.hole!.axes; expect(det(alone)).toBeCloseTo(-1, 9); expect(rightComes(alone)).toBe(-1);
  const fed = PLACES.filter(p => p.system.fed); expect(fed.length).toBeGreaterThan(3);
  for (const p of fed) for (const seed of [p.system.seed, 7, 4242]) {
    const s = holeSystem({ ...p.system, seed } as never), axes = placed(s, systemFrame(s, sceneFrame(MILKY_WAY_KPC_PER_UNIT), [0, 0, 0]), 0n as never, null).spheres.find(x => x.hole)!.hole!.axes;
    expect(det(axes), p.id).toBeCloseTo(-1, 9); expect(rightComes(axes), p.id).toBe(-1);
  }
});
