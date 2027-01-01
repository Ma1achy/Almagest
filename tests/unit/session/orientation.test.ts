import { expect, it } from 'vitest';
import { cross, dot, type Vector3 } from '../../../src/core/math/vec';
import { birthScene, fedHole, type Sphere } from '../../../src/engine/simulate/worlds/scene';
import { placed } from '../../../src/session/star-systems/scene';
import { outward } from '../../../src/universe/systems/orbits/outward';
import { makeSystem } from '../../../src/universe/systems/make';
import { places, turnOf } from '../../../src/universe/systems/orbits/orbit';
import { steps } from '../../../src/universe/time/clock';
import { sceneFrame } from '../../../src/universe/time/scene-frames';

const systemSpec = { seed: 1, mass: 1, age: 5, metals: 0 };

const row = (axes: readonly number[], i: number): Vector3 => [axes[i]!, axes[i + 1]!, axes[i + 2]!];
const determinant = (axes: readonly number[]) => dot(cross(row(axes, 0), row(axes, 3)), row(axes, 6));

it.each([
  [{ compact: 'pulsar-young' }, (s: Sphere) => s.compact?.axes],
  [{ compact: 'pulsar-young' }, (s: Sphere) => s.compact?.still],
  [{ compact: 'brown-dwarf' }, (s: Sphere) => s.gassy?.axes],
] as const)('places %j with a right-handed drawing frame', (spec, axesOf) => {
  const system = makeSystem({ ...systemSpec, ...spec });
  const picture = placed(system, sceneFrame(7), 0n, null), sphere = picture.spheres[0]!;
  const axes = axesOf(sphere);
  expect(axes).toBeDefined();
  expect(determinant(axes!)).toBeCloseTo(1, 12);
  expect(sphere.position).toEqual(outward(system)(places(system, 0n).get(sphere.id)!));
});

it('carries the maker’s planet axes and signed day through the same rotation', () => {
  const system = makeSystem({ ...systemSpec, stars: 1 }), frame = sceneFrame(7);
  const first = placed(system, frame, 0n, null).spheres.find(s => s.spin)!;
  const body = system.bodies.find(b => b.id === first.id)!;
  const t = steps(Math.abs(body.day) / 100);
  const later = placed(system, frame, t, null).spheres.find(s => s.id === body.id)!;
  const flip = outward(system), [x, y, z] = turnOf(system, body, t).map(flip);
  expect(later.spin!.axes).toEqual([...x!, ...y!, ...z!]);
  expect(later.spin!.way).toBe(body.day < 0 ? -1 : 1);
});

it('rotates young discs, feeding streams and orbits without reflecting any of them', () => {
  for (const [spec, axesOf] of [[{ birth: 'young' }, (s: Sphere) => s.birth?.axes], [{ compact: 'dwarf-nova' }, (s: Sphere) => s.eats?.axes]] as const) {
    const system = makeSystem({ ...systemSpec, ...spec }), axes = axesOf(placed(system, sceneFrame(7), 0n, null).spheres[0]!)!;
    const flip = outward(system), hand = determinant([[1, 0, 0], [0, 1, 0], [0, 0, 1]].flatMap(flip));
    expect(hand).toBeCloseTo(1, 12);
    expect(determinant(axes)).toBeCloseTo(1, 12);
  }
});

it('keeps standalone discs in their system frame', () => {
  expect(determinant(fedHole().spheres[0]!.hole!.axes)).toBe(1);
  expect(determinant(birthScene('young').spheres[0]!.birth!.axes)).toBe(1);
});
