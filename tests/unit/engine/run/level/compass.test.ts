import { tangentAxes } from '../../../../../src/makers/built/ways/ground-sample';
import { tangentBasisAt } from '../../../../../src/session/good-views/sample';
import { expect, it } from 'vitest';
import { cross, dot, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { standing, inFrame } from '../../../../../src/core/physics/frames/stand';
import { facingRows } from '../../../../../src/engine/render/camera/flight/orientation';
import { levelAt } from '../../../../../src/engine/sound/around/here';
import { BARE_SPHERE_BODY, evaluateHeadDirection, makeHeadScratch, updateListenerAxes } from '../../../../../src/engine/sound/mix/head.hot';
import { eastNorthToTangent, tangentToEastNorth, transportOnSphere } from '../../../../../src/makers/land/weather/math';

it.each([
  [1, 0, 0], [0, -1, 0], [1, 2, 3], [-4, 1, 2], [7, -4, -9],
  [-2, -1, -4], [3, 4, 80], [-4, -7, -90], [0, 1e-10, 1], [1e-10, -1e-10, -1],
] as Vector3[])('places two metres east on the right when looking north from (%s,%s,%s)', (x, y, z) => {
  const up = unit([x, y, z]), east = unit([-y, x, 0]), north = cross(up, east);
  const turn = standing(up), [right, down] = facingRows(inFrame(turn, [0, 1, 0]), up);
  expect(dot(tangentAxes(up)[0], east)).toBeCloseTo(1, 12);
  expect(dot(tangentBasisAt(up).north, north)).toBeCloseTo(1, 12);
  const offsetM = inFrame(turn, [2, 0, 0]);
  expect(dot(north, inFrame(turn, [0, 1, 0]))).toBeCloseTo(1, 12);
  expect(dot(right, east)).toBeCloseTo(1, 12);
  expect(dot(right, offsetM)).toBeCloseTo(2, 12);
  expect(dot(down, offsetM)).toBeCloseTo(0, 12);
});

it.each([1, -1])('uses the zero meridian at pole %i', sign => {
  const turn = standing([0, 0, sign]);
  expect(inFrame(turn, [1, 0, 0])[1]).toBeCloseTo(1, 12);
  expect(inFrame(turn, [0, 1, 0])[0]).toBeCloseTo(-sign, 12);
});

it('hears an eastern source in the right ear when facing local north', () => {
  const up = unit([3, 4, -18]), ahead = inFrame(standing(up), [0, 1, 0]);
  const head = makeHeadScratch();
  expect(dot(levelAt(up).east, [-.8, .6, 0])).toBeCloseTo(1, 12);
  updateListenerAxes(ahead, up, 0, head.axes);
  evaluateHeadDirection([-.8, .6, 0], [2], 0, BARE_SPHERE_BODY, { soundMps: 343 }, 48000, 'headphones', head);
  expect(head.delayS[1]).toBeLessThan(head.delayS[0]!);
  expect(head.bandRight.at(-1)!).toBeGreaterThan(head.bandLeft.at(-1)!);
});

it('carries a particle along both components of the local wind arrow', () => {
  const up = unit([1, 2, -9]), turn = standing(up), wind = eastNorthToTangent(up, 7, -3);
  const [east, north] = tangentToEastNorth(up, wind);
  const arrow = inFrame(turn, [east, north, 0]), after = transportOnSphere(up, wind, 10, 6e6);
  expect(dot(unit(arrow), unit(wind))).toBeCloseTo(1, 12);
  expect(dot(arrow, after)).toBeGreaterThan(0);
  expect(dot(cross(up, arrow), after)).toBeCloseTo(0, 12);
});
