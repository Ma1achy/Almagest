import { expect, it } from 'vitest';
import { unit, type Vector3 } from '../../../../../src/core/math/vec';
import { wayTerrainFromGround } from '../../../../../src/engine/simulate/ways/terrain';
import { evaluateWayStep } from '../../../../../src/makers/built/ways/routes/cost';
import type { GroundSample } from '../../../../../src/makers/built/ways/ground-sample';
import { WAY_BASE_LIST } from '../../../../../src/makers/built/ways/record';
import { STRANGE_WORLDS } from '../../../../../src/makers/cosmos/strange/catalogue';
import { datumOf, figureRiseM, plumbUp } from '../../../../../src/makers/land/planet-sites/land/ground/datum';

it('goes over the plain of a world that spins fast as over that of a round one', () => {
  const { shape } = STRANGE_WORLDS.find(record => record.id === 'fast-spinner')!, datum = datumOf(shape)!, radiusM = shape.meanRadiusM, runM = 400;
  const who = WAY_BASE_LIST.find(base => base.parts.land.enabled)!;
  const air = { kelvin: 288, pressurePa: 101325, airDensityKgM3: 1.2, waterSurfaceM: null, waterDepthM: 0, waterFlowMps: [0, 0, 0] as Vector3 };
  const on = (direction: Vector3): GroundSample => {
    const riseM = figureRiseM(datum, radiusM, direction), up = plumbUp(datum, direction);
    const terrain = wayTerrainFromGround({ heightM: riseM, normal: up, looseM: 0.2, plumbUp: up }, { surfacePresent: false }, 0, 0, direction, runM);
    expect(terrain.slopeTan).toBeLessThan(1e-6);
    return { ...terrain, ...air, heightM: riseM, figureRiseM: riseM };
  };
  const from = on(unit([1, 0.2, 1])), to = on(unit([1, 0.2, 1 + 2 * runM / radiusM]));
  expect(Math.abs(to.heightM - from.heightM)).toBeGreaterThan(5);
  const flat = { ...from, heightM: 0, figureRiseM: 0 };
  const way = (a: GroundSample, b: GroundSample) => evaluateWayStep(who, a, b, 'ground', 'ground', 0, 0, runM);
  const over = way(from, to), level = way(flat, flat);
  expect(over).toEqual({ ...level, costS: expect.closeTo(level.costS, 6), durationS: expect.closeTo(level.durationS, 6), speedMps: expect.closeTo(level.speedMps, 6) });
});
