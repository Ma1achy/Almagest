import { expect, it } from 'vitest';
import { dot, scale, sub, unit, type Vector3 } from '../../../../src/core/math/vec';
import { STRANGE_WORLDS } from '../../../../src/makers/cosmos/strange/catalogue';
import { datumOf, figureRiseM, plumbUp } from '../../../../src/makers/land/planet-sites/land/ground/datum';
import { measureSightline, type WorldFaces } from '../../../../src/session/good-views/sample';
import type { Ground } from '../../../../src/kinds/land/planet/land/ground/gives';
import { succeeded } from '../../../../src/core/result';
import { steps } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

it('sees a plain on a world that spins fast, and no mountain in its bulge', () => {
  const { shape } = STRANGE_WORLDS.find(record => record.id === 'fast-spinner')!, datum = datumOf(shape)!, radiusM = shape.meanRadiusM, plainM = 40;
  const ground: Ground = { radiusM, at({ direction }) {
    const riseM = figureRiseM(datum, radiusM, direction), up = plumbUp(datum, direction);
    return succeeded({ figureRiseM: riseM, plumbUp: up, reliefM: plainM, normal: up, rockId: 'basalt', looseM: 1 });
  } };
  const world = { seed: 1, baseMoment: steps(0), radiusM, dayS: 9000, ground, waters: null, weather: null, things: null, age: null, lightFace: null, weatherFace: null, baseLight: null } as unknown as WorldFaces;
  const direction: Vector3 = unit([1, 0.2, 1]), riseM = figureRiseM(datum, radiusM, direction);
  for (const bearingDeg of [0, 90, 180]) {
    const { sight, stand, basis } = valueOf(measureSightline(world, direction, bearingDeg, 50));
    expect(Math.abs(riseM)).toBeGreaterThan(1000);
    expect(sight.groundHeightM).toBeCloseTo(plainM, 3);
    expect(sight.reliefM).toBeLessThan(0.01);
    expect(sight.standSlopeSin).toBeLessThan(1e-6);
    // source: OURS, the eye looks down to the place it aims at on the plain by its own height over the way there, and by nothing of the figure
    expect(stand.pitchDeg + Math.asin(1.7 / sight.targetDistanceM) * 180 / Math.PI).toBeCloseTo(0, 1);
    expect(dot(basis.up, plumbUp(datum, direction))).toBeCloseTo(1, 10);
    expect(dot(sub([...stand.eyeM] as Vector3, scale(direction, radiusM + riseM + plainM)), direction)).toBeCloseTo(1.7, 1);
  }
});
