import { expect, it } from 'vitest';
import { valueOf } from '../../../../names/value';
import { openGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/face';
import { gasLevelsMatterAt, starTreePopulationAt } from '../../../../../../src/makers/cosmos/galaxy/laws/local/matter';
import { galaxyAt } from '../../../../../../src/makers/cosmos/galaxy/laws/place';
import { USUAL_SPIRAL_RECORD } from '../../../../../../src/makers/cosmos/galaxy/laws/records';

it('reads the gas mass and stellar population at the same place and time', () => {
  const laws = openGalaxyLaws(USUAL_SPIRAL_RECORD);
  const positionKpc = [6, 2, 0] as const;
  const state = valueOf(galaxyAt(laws, positionKpc));
  const matter = valueOf(gasLevelsMatterAt(laws, positionKpc));
  const stars = valueOf(starTreePopulationAt(laws, positionKpc));
  expect(matter[7]).toBe(matter.slice(0, 6).reduce((sum, density) => sum + density, 0));
  expect(matter[6]).toBeLessThanOrEqual(matter[7]);
  expect(stars.stellarMassMsunPc3).toBe(state.stars.massMsunPc3);
  expect(stars.elements).toEqual(state.elements.inventory);
  expect(stars.bands[3]).toEqual(state.stars.over1Gyr);
});
