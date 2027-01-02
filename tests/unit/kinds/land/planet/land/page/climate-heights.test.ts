import { expect, it } from 'vitest';
import { sameHeights } from '../../../../../../../src/engine/render/ground/relief';
import type { Patch } from '../../../../../../../src/kinds/land/planet/land/ground/patch';
import { pageOf } from '../../../../../../../src/kinds/land/planet/land/page/work';
import { atOnce } from '../../../../../../../src/core/workers/steps';
import { airSteps, charterSteps } from '../../../../../../../src/makers/land/planet-sites/living/globe';
import { WORLDS } from '../../../../../../../src/makers/land/planet-sites/living/record';

it('brings no new height with the climate of a world', () => {
  const planet = { ...WORLDS.wet, seed: 102953 }, radiusM = 6e6, land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet };
  const form = atOnce(charterSteps(planet, radiusM)), air = atOnce(airSteps(planet, radiusM, form));
  for (const [level, i, j] of [[2, 1, 1], [8, 80, 100], [14, 5120, 6400]] as const) {
    const [bare, warm] = [form, { ...form, air }].map(preview => pageOf({ land, radiusM, face: 0, level, i, j, side: 4, relief: true, preview }).page as Patch & { relief: Float32Array });
    expect(warm!.heightM.every(Number.isFinite)).toBe(true);
    expect(warm!.heightM).toEqual(bare!.heightM);
    expect(sameHeights({ relief: warm!.relief, middleM: 0 }, { relief: bare!.relief, middleM: 0 }), `level ${level}`).toBe(true);
  }
}, 120000);
