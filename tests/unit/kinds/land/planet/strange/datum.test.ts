import { expect, it } from 'vitest';
import { CELLS, direction } from '../../../../../../src/core/math/geometry/cube';
import { dot, len, type Vector3 } from '../../../../../../src/core/math/vec';
import { STRANGE_WORLDS } from '../../../../../../src/makers/cosmos/strange/catalogue';
import { surfaceRadiusAlong } from '../../../../../../src/makers/cosmos/strange/radius';
import { datumOf, plumbUp } from '../../../../../../src/makers/land/planet-sites/land/ground/datum';
import { endsOf, groundRelief, sheet, unevenOf, world } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { ball } from '../../../../../../src/engine/render/debug-picture/surface/sphere';
import { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import { formSystem } from '../../../../../../src/universe/systems/make';
import { surfaceOf } from '../../../../../../src/session/deep-field/dated-surface';

it.each(['tidal-egg', 'fast-spinner', 'contact-binary'])('uses the same %s datum in the globe and every page', id => {
  const { shape } = STRANGE_WORLDS.find(record => record.id === id)!;
  const datum = datumOf(shape)!;
  const radiusM = shape.meanRadiusM;
  const plain = { seed: 42, gravity: 9, oldestGyr: 0.8 };
  const land = { ...plain, datum };
  const body = world(land, radiusM);
  const control = world(plain, radiusM);
  const bounds = endsOf(land, radiusM);
  expect(unevenOf(land, radiusM)).toBe(true);
  const scene = new FlatScene();
  const points: Vector3[] = [];
  scene.triangle = (_frame, a, b, c) => { points.push([...a], [...b], [...c]); };
  ball(scene, 0, [0, 0, 0], radiusM, 0, 4, datum);
  const d = direction(0, 0, 0.5);
  const up = plumbUp(datum, d);
  expect(len(up)).toBeCloseTo(1, 10);
  expect(dot(up, d)).toBeLessThan(0.999999);
  const expected = surfaceRadiusAlong(datum.figure, d);
  if (!expected.ok) throw Error(expected.error.kind);
  expect(points.some(p => dot(p, d) / len(p) > 1 - 1e-12 && Math.abs(len(p) - expected.value) < 1e-6)).toBe(true);
  for (const level of [0, 3]) {
    const read = (w: typeof body) => sheet(w, 0, level, CELLS * 2 ** level / 2, 3 * CELLS * 2 ** level / 4, 1, 1).h[0]!;
    const heightM = read(body);
    expect(groundRelief(body, level)(d)).toBe(groundRelief(control, level)(d));
    expect(heightM).toBeLessThan(bounds.top);
    expect(heightM).toBeGreaterThan(bounds.bottom);
    expect(radiusM + heightM - read(control)).toBeCloseTo(expected.value, 6);
  }
});

it('derives two distinct figures in one seeded system', () => {
  const system = formSystem({ mass: 0.55, age: 4.6, seed: 1, metals: 0 });
  const figure = (id: string) => surfaceOf(system, system.bodies.find(b => b.id === id)!, 0n).land?.datum?.figure;
  expect(figure('B4')?.kind).toBe('oblate');
  expect(figure('A3-a')?.kind).toBe('tidal-egg');
  expect(figure('A1')).toBeUndefined();
});
