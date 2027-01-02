import * as gravity from '../../../../../../src/makers/cosmos/galaxy/laws/local/potential';
import { expect, it, vi } from 'vitest';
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

it('samples the dated stellar bands without evaluating the full gravitational potential at each child', () => {
  const laws = openGalaxyLaws(USUAL_SPIRAL_RECORD);
  const potential = vi.spyOn(gravity, 'potentialAtPointKm2S2');
  try {
    for (const position of [[0, 0, 0], [2, -3, 0.1], [40, 3, 5]] as const) {
      const moment = laws.record.referenceMoment - 123456789n;
      const state = valueOf(galaxyAt(laws, position, moment));
      expect(potential).toHaveBeenCalled();
      potential.mockClear();
      const stars = valueOf(starTreePopulationAt(laws, position, moment));
      expect(potential).not.toHaveBeenCalled();
      expect(stars.starsPerPc3).toBe(state.stars.numberPerPc3);
      expect(stars.lightLsunPc3).toBe(state.stars.lightLsunPc3);
      expect(stars.elements).toStrictEqual(state.elements.inventory);
      expect(stars.bands).toStrictEqual([state.stars.under10Myr, state.stars.from10To100Myr, state.stars.from100MyrTo1Gyr, state.stars.over1Gyr]);
    }
  } finally { potential.mockRestore(); }
});
