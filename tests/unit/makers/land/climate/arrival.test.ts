import { expect, it, vi } from 'vitest';
import { atOnce } from '../../../../../src/core/workers/steps';
import { gridOf, routeClimateSteps } from '../../../../../src/makers/land/climate';
import { CLIMATE_SIDE, charterSteps, finerClimate, globeSteps, groundClimateSteps } from '../../../../../src/makers/land/planet-sites/living/globe';
import { nodesOf } from '../../../../../src/makers/land/planet-sites/living/net';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';

it('serves the ground climate before adding seasonal river flow', () => {
  const planet = WORLDS.wet;
  const radiusM = 6.371e6;
  const charter = atOnce(charterSteps(planet, radiusM));
  const grid = gridOf(16);
  const stencil = vi.spyOn(grid, 'four');
  try {
    const early = atOnce(groundClimateSteps(planet, radiusM, charter));
    const { air } = early;
    expect(stencil).toHaveBeenCalledTimes(nodesOf(CLIMATE_SIDE));
    expect(air.seasonal).not.toHaveProperty('rivers');

    const withRivers = atOnce(globeSteps(planet, radiusM, { ...charter, ...early }));
    expect(withRivers.seasonal.solution).toBe(air.seasonal.solution);
    expect(withRivers.seasonal.rivers).toEqual(atOnce(routeClimateSteps(air.seasonal)).rivers);
    expect(withRivers.rain).toBe(air.rain);
    expect(withRivers.warmth).toBe(air.warmth);
    expect(withRivers.thirst).toBe(air.thirst);
    expect(finerClimate(withRivers, [1, 0, 0])).toEqual(finerClimate({ ...air, seed: planet.seed }, [1, 0, 0]));
  } finally {
    stencil.mockRestore();
  }
});
