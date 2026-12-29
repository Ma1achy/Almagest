import { expect, it } from 'vitest';
import { solveInside, SOLAR_SYSTEM_PRESETS } from '../../../../../src/makers/cosmos/interiors/face';
import { crustCause, crustOf, PLATE_ROW } from '../../../../../src/makers/land/planet-sites/living/crust';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { EARTH_M } from '../../../../../src/universe/systems/record';

it('uses interior heat, volcanism and plate motion on the dry surface', () => {
  const input = SOLAR_SYSTEM_PRESETS.earth!;
  const hot = solveInside({ ...input, waterShare: 0, surfaceWarmthK: 600, ageGyr: 0.7 });
  const tide = solveInside({ ...input, waterShare: 0, surfaceWarmthK: 215, tidalPowerW: 4 * Math.PI * EARTH_M ** 2 * 2 });
  const quiet = solveInside({ ...input, waterShare: 0, surfaceWarmthK: 215, ageGyr: 12 });
  expect(hot.ok && tide.ok && quiet.ok).toBe(true);
  if (!hot.ok || !tide.ok || !quiet.ok) return;
  const planet = { ...WORLDS.dry, gravity: WORLDS.wet.gravity };
  const mapped = (reading: typeof hot.value) => {
    const geology = crustCause(planet, reading);
    expect(geology.heat).toBe(reading.heat.surfaceFluxWm2);
    return crustOf({ ...planet, age: reading.ageGyr, warmth: reading.surfaceWarmthK, tectonics: geology }, reading.shape.meanRadiusM);
  };
  expect(hot.value.heat.tectonicRegime).toBe('episodic');
  expect(tide.value.heat.tectonicRegime).toBe('pipe-heat');
  expect(quiet.value.heat.tectonicRegime).toBe('stagnant-lid');
  const plates = mapped(hot.value);
  const volcanoes = mapped(tide.value);
  const still = mapped(quiet.value);
  expect(plates.plates.length / PLATE_ROW).toBeGreaterThan(1);
  expect(still.plates.length / PLATE_ROW).toBe(1);
  expect(volcanoes.vents.length).toBeGreaterThan(still.vents.length);
});
