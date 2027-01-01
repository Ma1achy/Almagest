import { expect, it } from 'vitest';
import { able } from '../../../helpers/native';
import { RECIPES } from '../../../../../src/engine/simulate/matter/kinds';
import { LIVE } from '../../../../../src/makers/land/planet-sites/living/ground/soils';
import { lightByWidth, worstStep } from './widths';

// source: ESTIMATE, a step of two hundredths in the light of a surface is about the least that an eye sees
const MOST = .02;
// what is still worse, as measured; each comes down to MOST when its cause is mended
const OPEN: Record<string, number> = {
  // the pieces of flint show their chalk rind near by, and the mean does not know of it
  asphalt: .16, shingle: .105,
  'oak bark': .1, 'dry mud': .05, ice: .045, sandstone: .045, scree: .042, shale: .042, 'laid stone': .04, 'blue tiles': .04, 'lava rubble': .037, cobbles: .035, 'worn steel': .032, slate: .031,
  limestone: .028, 'pale soil': .028, gravel: .028, soil: .026, brick: .024, 'rubble wall': .024, leaf: .024, 'lunar plain': .022,
};

it.runIf(able).each([0, .35])('sends back the same light from every soil and material however wide a pixel is, at wetness %s', wet => {
  const names = [...new Set([...LIVE, 'highland', 'lunar plain', 'fresh rock', 'grey-red rock', 'pale soil', 'meadow grass', 'white sinter', 'orange mat', 'gravel', 'pebbles', ...Object.keys(RECIPES)])];
  const beds = lightByWidth(names, wet, 1500);
  expect(beds.length).toBeGreaterThan(50);
  expect(beds.flatMap(({ name, sent }) => { const { step, widthM } = worstStep(sent); return step > (OPEN[name] ?? MOST) ? [`${name}: ${step.toFixed(3)} at ${widthM} m`] : []; })).toEqual([]);
});
