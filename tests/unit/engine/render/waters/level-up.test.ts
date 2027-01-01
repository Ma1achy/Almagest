import { expect, it } from 'vitest';
import { dot, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { waterRows } from '../../../../../src/engine/render/debug-picture/scene';
import pass from '../../../../../src/engine/render/waters/pass.wgsl?raw';
import { STRANGE_WORLDS } from '../../../../../src/makers/cosmos/strange/catalogue';
import { solveFigure } from '../../../../../src/makers/cosmos/strange/shape';
import { datumRadiusM, levelUp } from '../../../../../src/makers/land/planet-sites/land/ground/datum-radius';

it('lays out a corner of the water for the plain picture as it is recorded', () => {
  const struct = /struct WaterVertex \{([^}]*)\}/.exec(pass)![1]!;
  const floats = { Point: 8, vec4f: 4, vec3f: 3, f32: 1 } as const;
  const words = [...struct.matchAll(/: (Point|vec4f|vec3f|f32)/g)].reduce((sum, [, type]) => sum + floats[type as keyof typeof floats], 0);
  expect(words).toBe(4 * waterRows.rows);
});

it('tells the way square to the still water of a flattened world, and the radius on a round one', () => {
  const { shape } = STRANGE_WORLDS.find(record => record.id === 'fast-spinner')!, figure = solveFigure(shape), radiusM = figure.meanRadiusM, datum = { shape, figure };
  const way: Vector3 = unit([1, 0.3, 1]), up = levelUp({ radiusM, land: { datum } }, way);
  const at = (d: Vector3): Vector3 => { const r = datumRadiusM(datum, unit(d)); return unit(d).map(x => x * r) as Vector3; };
  for (const step of [[1e-5, 0, 0], [0, 1e-5, 0], [0, 0, 1e-5]] as const) {
    const a = at([way[0] + step[0], way[1] + step[1], way[2] + step[2]]), b = at([way[0] - step[0], way[1] - step[1], way[2] - step[2]]);
    expect(dot(unit([a[0] - b[0], a[1] - b[1], a[2] - b[2]]), up)).toBeCloseTo(0, 6);
  }
  expect(dot(way, up)).toBeLessThan(0.999);
  expect(levelUp({ radiusM }, way)).toBe(way);
});
