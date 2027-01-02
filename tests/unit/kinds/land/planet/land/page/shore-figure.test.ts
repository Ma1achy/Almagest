import { expect, it } from 'vitest';
import { direction } from '../../../../../../../src/core/math/geometry/cube';
import { shoreOf } from '../../../../../../../src/kinds/land/planet/land/page/shore';
import { STRANGE_WORLDS } from '../../../../../../../src/makers/cosmos/strange/catalogue';
import { datumOf, figureRiseM } from '../../../../../../../src/makers/land/planet-sites/land/ground/datum';
import { groundHeight, world } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { WORLDS, type Planet } from '../../../../../../../src/makers/land/planet-sites/living/record';
import { seaCore } from '../../../../../../../src/makers/land/sea/core';
import { shoreLevel } from '../../../../../../../src/makers/land/waters/shore/frame';

const BED = 29, STRIDE = 32;

it('solves a shore of a world that spins fast as that of a round one, and sets it on the figure', async () => {
  await seaCore.soon();
  const shape = STRANGE_WORLDS.find(record => record.id === 'fast-spinner')!.shape, radiusM = shape.meanRadiusM, datum = datumOf(shape)!;
  const planet = WORLDS.wet as Planet, round = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet }, level = shoreLevel(radiusM) - 2, heightM = groundHeight(world(round, radiusM), level);
  const side = 2 ** level, step = side >> 7;
  let tile: { face: number; level: number; i: number; j: number } | undefined;
  for (let j = step; j < side - step && !tile; j += step) for (let i = step; i < side - step && !tile; i += step) {
    const at = (x: number) => heightM(direction(0, 2 * (x + 0.5) / side - 1, 2 * (j + 0.5) / side - 1));
    if (!(at(i) < 0 && at(i + step) > 0)) continue;
    let sea = i, land = i + step;
    while (land - sea > 1) { const middle = sea + land >> 1; if (at(middle) > 0) land = middle; else sea = middle; }
    tile = { face: 0, level, i: land, j };
  }
  expect(tile, 'a coast on the first face').toBeDefined();
  const ask = { radiusM, tile: tile!, levelM: 0, sea: { heightM: 1.5, periodS: 8, directionRad: 0.4, windMS: 0, windRad: 0 } };
  const plain = shoreOf({ ...ask, land: round }), flattened = shoreOf({ ...ask, land: { ...round, datum } });
  expect(plain.figureRiseM).toBeUndefined();
  expect(flattened.frame.middle.map(x => x.toFixed(7))).toEqual(plain.frame.middle.map(x => x.toFixed(7)));
  expect(flattened.figureRiseM).toBeCloseTo(figureRiseM(datum, radiusM, flattened.frame.middle), 6);
  expect(Math.abs(flattened.figureRiseM!)).toBeGreaterThan(100);
  expect(flattened.levelM).toBe(plain.levelM);
  let worstM = 0;
  for (let i = BED; i < plain.rows.length; i += STRIDE) worstM = Math.max(worstM, Math.abs(flattened.rows[i]! - plain.rows[i]!));
  expect(worstM).toBeLessThan(0.02);
}, 120000);
