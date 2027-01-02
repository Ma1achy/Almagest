import { expect, it } from 'vitest';
import { add, dot, scale, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { STRANGE_WORLDS } from '../../../../../src/makers/cosmos/strange/catalogue';
import { datumOf, placedOver, plumbUp } from '../../../../../src/makers/land/planet-sites/land/ground/datum';
import { levelUp } from '../../../../../src/makers/land/planet-sites/land/ground/datum-radius';
import type { AirWindowsRecord } from '../../../../../src/makers/shared/light/records';
import { overDesign } from '../../../../../src/makers/shared/light/sources/design';
import { steps } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';

const { shape } = STRANGE_WORLDS.find(record => record.id === 'fast-spinner')!, radiusM = shape.meanRadiusM, land = { datum: datumOf(shape)! }, FAR_M = 1.5e11;
const air: AirWindowsRecord = { kind: 'air-windows', wetSurface: false, address: 'fast', surfacePressurePa: 1e5, temperatureK: 288, gravityMS2: 9, gases: { o2: 0.2 }, observerAltitudeM: 0, areaM2: 1, dustDepthV: 0.05 };
const places: readonly [string, Vector3][] = [['the equator', [1, 0, 0]], ['the middle', unit([1, 0.2, 1])], ['the pole', [0, 0, 1]]];

it.each(places)('stands the star as high over the level at %s of a flattened world as over a round one', (_, direction) => {
  const up = levelUp({ radiusM, land }, direction), way = unit(add([0, 1, 0], up, -up[1]));
  // source: MEASURED, the solved figure of this world lies up to 2.8 degrees off square to its own pull
  expect(dot(up, plumbUp(land.datum, direction))).toBeGreaterThan(Math.cos(3 * Math.PI / 180));
  for (const heightDeg of [40, 3, -2, -12]) {
    const h = heightDeg * Math.PI / 180, high = (level: Vector3, along: Vector3) => scale(add(scale(along, Math.cos(h)), level, Math.sin(h)), FAR_M);
    const stars = (fromM: Vector3, atM: Vector3) => [{ id: 'sun', positionM: add(fromM, atM), radiusM: 7e8, temperatureK: 5772 }];
    const seen = valueOf(overDesign(steps(0), { radiusM, land, air, stars: stars(placedOver({ radiusM, land }, direction, 50), high(up, way)) }).incident({ direction, heightM: 50, cellM: 1 }, visibleBands));
    const round = valueOf(overDesign(steps(0), { radiusM, air, stars: stars([0, 0, radiusM + 50], high([0, 0, 1], [0, 1, 0])) }).incident({ direction: [0, 0, 1], heightM: 50, cellM: 1 }, visibleBands));
    expect(seen.shadow).toBeCloseTo(round.shadow, 6);
    for (const k of [0, 1, 2]) {
      expect(Math.abs(seen.directNmgy[k]! - round.directNmgy[k]!)).toBeLessThanOrEqual(1e-3 * round.directNmgy[k]!);
      expect(Math.abs(seen.skyNmgy[k]! - round.skyNmgy[k]!)).toBeLessThanOrEqual(1e-3 * round.skyNmgy[k]!);
    }
  }
});
