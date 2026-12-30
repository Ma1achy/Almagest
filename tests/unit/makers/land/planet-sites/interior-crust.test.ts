import { expect, it } from 'vitest';
import { solveInside, SOLAR_SYSTEM_PRESETS } from '../../../../../src/makers/cosmos/interiors/face';
import { crustCause, crustOf, PLATE_ROW } from '../../../../../src/makers/land/planet-sites/living/crust';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { EARTH_M } from '../../../../../src/universe/systems/record';
import { historyOf } from '../../../../../src/makers/land/terrain/history';
import { STONES } from '../../../../../src/makers/land/terrain/history/stone';
import { EARTH, LIQUID } from '../../../../../src/makers/land/terrain/history/world';
import { basins, exposure } from '../../../../../src/makers/land/terrain/craters-law';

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
  expect(plates.upliftIndex.some(index => index > 0)).toBe(true);
  expect(still.upliftIndex.every(index => index === 0)).toBe(true);
  expect(volcanoes.vents.length).toBeGreaterThan(still.vents.length);
});

it('keeps the places and dates of impacts after the atmosphere went away', () => {
  const law = { g: EARTH.g, mars: true, wear: 2, dmin: 6 };
  const first = basins(EARTH_M, exposure(3.9), law, 7);
  const maxExposurePerKm2 = exposure(1.8);
  const survivors = first.filter(crater => crater.n1 <= maxExposurePerKm2);
  expect(survivors.length).toBeGreaterThan(0);
  expect(survivors.length).toBeLessThan(first.length);
  expect(basins(EARTH_M, exposure(3.9), { ...law, maxExposurePerKm2 }, 7)).toEqual(survivors);
});

it('weathers the rock only during the part of a former sea it was old enough to see', () => {
  const wet = { T: 290, p: 80_000, sun: 1, rain: 0.6, heat: 0.1, gust: 0.5, liquid: LIQUID.water, salts: 1 };
  const seas = [{ fromYearsAgo: 300_000, toYearsAgo: 100_000, weather: wet }];
  const dry = { ...EARTH, liquid: null, rain: 0, formerSeas: seas };
  expect(historyOf(dry, STONES.granite, 10_000, 175_000).filter(episode => episode.then)).toEqual(
    ['rot', 'run', 'settle'].map(process => ({ process, years: 75_000, then: { ...wet, life: 0 } })),
  );
  expect(historyOf(dry, STONES.granite, 10_000, 50_000).some(episode => episode.then)).toBe(false);
});
