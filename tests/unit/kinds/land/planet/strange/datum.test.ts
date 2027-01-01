import { expect, it } from 'vitest';
import { CELLS, direction } from '../../../../../../src/core/math/geometry/cube';
import { dot, len, scale, type Vector3 } from '../../../../../../src/core/math/vec';
import { STRANGE_WORLDS } from '../../../../../../src/makers/cosmos/strange/catalogue';
import { surfaceRadiusAlong } from '../../../../../../src/makers/cosmos/strange/radius';
import { datumOf, plumbAt, plumbUp } from '../../../../../../src/makers/land/planet-sites/land/ground/datum';
import { effectiveGravityVecMS2 } from '../../../../../../src/makers/cosmos/strange/shape';
import { datumRadiusM, levelUp } from '../../../../../../src/makers/land/planet-sites/land/ground/datum-radius';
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

const spun = (spinPeriodS: number, massKg = 5.9722e24, momentOfInertiaFactor = 0.33) => {
  const { shape } = STRANGE_WORLDS.find(record => record.id === 'fast-spinner')!;
  return datumOf({ ...shape, meanRadiusM: 6.371e6, massKg, spinPeriodS, momentOfInertiaFactor })!;
};
const latitudes = Array.from({ length: 19 }, (_, n): Vector3 => [Math.cos(n * Math.PI / 36), 0, Math.sin(n * Math.PI / 36)]);

// source: a body that gives way to its own pull has a level surface, so its plumb line stands square to its figure; the pull is worked out apart from the figure's normal
it.each([86164, 28800, 18000, 14400, 12600])('pulls square to the figure of a world that turns once in %i s', spinPeriodS => {
  const datum = spun(spinPeriodS), body = { radiusM: 6.371e6, land: { datum } };
  const offDeg = Math.max(...latitudes.map(way => {
    const pull = effectiveGravityVecMS2(datum.shape, datum.figure, scale(way, datumRadiusM(datum, way)));
    expect(plumbUp(datum, way)).toEqual(levelUp(body, way));
    return Math.acos(Math.min(1, -dot(pull, levelUp(body, way)) / len(pull))) * 180 / Math.PI;
  }));
  expect(offDeg).toBeLessThan(0.25);
});

// source: WGS 84, normal gravity of 9.78033 m/s2 at the equator and 9.83218 at the pole
it('gives the Earth its gravity at the equator and at the pole', () => {
  const datum = spun(86164), pull = (way: Vector3) => plumbAt(datum, way).gravityMS2;
  expect(pull([1, 0, 0])).toBeCloseTo(9.7803, 2);
  expect(pull([0, 0, 1])).toBeCloseTo(9.8322, 2);
});
