import { expect, it } from 'vitest';
import { cellLevel } from '../../../../../../../src/engine/run/things/ground/strewn';
import { faceOf, texelM } from '../../../../../../../src/core/math/geometry/cube';
import { add, cross, dot, mix, scale, unit, type Vector3 } from '../../../../../../../src/core/math/vec';
import { sheet, world } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { REACH } from '../../../../../../../src/makers/land/planet-sites/living/globe';
import { globeOf, type LivingSheet } from '../../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { bentPlaceM } from '../../../../../../../src/makers/land/waters/rivers/inland';
import { livingScene } from '../../../../../../../src/kinds/land/planet/living/example';

const HALF_SCAN = 400;

function surfaceCrossing(route: Float32Array, offset: number, radiusM: number, footprintM: number, seed: number): Vector3 {
  const start: Vector3 = [route[offset]!, route[offset + 1]!, route[offset + 2]!];
  const end: Vector3 = [route[offset + 3]!, route[offset + 4]!, route[offset + 5]!];
  const middleM = scale(unit(mix(start, end, 0.5)), radiusM);
  const across = unit(cross(start, end));
  const surfaceAt = (distanceM: number) => scale(unit(add(middleM, across, distanceM)), radiusM);
  const signedBankM = (distanceM: number) => dot(across, bentPlaceM(surfaceAt(distanceM), footprintM, radiusM, seed));
  let belowM = -HALF_SCAN * footprintM, aboveM = -belowM;
  const reach = `reach ${offset / REACH}`;
  expect(signedBankM(belowM), reach).toBeLessThan(0);
  expect(signedBankM(aboveM), reach).toBeGreaterThan(0);
  while (aboveM - belowM > footprintM / 16) {
    const atM = (aboveM + belowM) / 2;
    if (signedBankM(atM) > 0) aboveM = atM;
    else belowM = atM;
  }
  return surfaceAt((aboveM + belowM) / 2);
}

it('every river of the map runs over the ground: a line across it meets its water', () => {
  const body = livingScene('wet').spheres.find(x => x.id === 'world')!;
  const { radiusM, planet } = body;
  const ground = world(body.land!, radiusM), route = globeOf(planet!, radiusM).rivers;
  const count = route.length / REACH, level = cellLevel(radiusM, 4000), samplesAcross = 64 * 2 ** level;
  const footprintM = texelM(radiusM, level), dry: number[] = [];
  for (let i = 0; i < 160; i++) {
    const id = Math.floor((i + 0.5) * count / 160), offset = id * REACH;
    if (route[offset + 6]! <= 1) continue;
    const { face, u, v } = faceOf(surfaceCrossing(route, offset, radiusM, footprintM, planet!.seed));
    const x = Math.round((u + 1) / 2 * samplesAcross), y = Math.round((v + 1) / 2 * samplesAcross);
    const met = [false, true].some(vertical => {
      const scan = sheet(ground, face, level, vertical ? x - 1 : x - HALF_SCAN, vertical ? y - HALF_SCAN : y - 1,
        vertical ? 3 : 2 * HALF_SCAN, vertical ? 2 * HALF_SCAN : 3) as LivingSheet;
      return scan.water.some((share, j) => share > 0.125 && scan.h[j]! > 1);
    });
    if (!met) dry.push(id);
  }
  expect(dry).toEqual([]);
});
