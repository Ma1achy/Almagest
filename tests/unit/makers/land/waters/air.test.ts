import { describe, expect, it } from 'vitest';
import { density as co2Density } from '../../../../../src/core/physics/matter/dense-co2';
import { pressurePerDensityM2S2 } from '../../../../../src/core/physics/matter/gas-scale';
import { succeeded } from '../../../../../src/core/result';
import { molar } from '../../../../../src/makers/land/planet-sites/living/record';
import { waterAt, type WatersWorld } from '../../../../../src/makers/land/waters/face';
import type { Gases } from '../../../../../src/universe/systems/air/sea';

const temperatureK = 320;
const ocean: WatersWorld = {
  seed: 42, radiusM: 6_371_000, gravityMS2: 9.81, ageGyr: 4.5, dayS: 86_164, tiltRad: 0.4,
  waterShare: 0.71, warmthK: temperatureK, pressurePa: 200_000, airMolarMassKgMol: molar({}), saltGKg: 35,
  bedHeightM: d => -1000 + 2000 * d[1],
  climateAt: () => ({ warmthK: temperatureK, windEastMS: 14, windNorthMS: 0, rainMYr: 1, currentWarmingK: 0, inlandShare: 0.2 }),
};

function read(gases: Gases, pressurePa = ocean.pressurePa) {
  const world = { ...ocean, gases, pressurePa, airMolarMassKgMol: molar(gases) };
  const reading = waterAt(world, { dir: [1, 0, 0], footprintM: 10 }, 0n);
  if (!reading.ok) throw new Error(reading.error.kind);
  return reading.value;
}

describe('the air driving the sea', () => {
  it('drives stronger waves, currents and coastal setup with heavier gas at the same pressure and wind', () => {
    const light = read({ h2: 0.9, he: 0.1 });
    const heavy = read({ co2: 1 });
    const hydrogenMixKgMol = 0.9 * 0.002016 + 0.1 * 0.004003;
    const lightDensity = ocean.pressurePa / pressurePerDensityM2S2(temperatureK, hydrogenMixKgMol);
    const ratio = co2Density(temperatureK, ocean.pressurePa) / lightDensity;
    expect(heavy.current.parts.wind[0] / light.current.parts.wind[0]).toBeCloseTo(ratio, 3);
    expect(heavy.wave.significantHeightM).toBeGreaterThan(light.wave.significantHeightM);
    expect(heavy.level.stormSurgeM).toBeGreaterThan(light.level.stormSurgeM);
  });

  it('uses compressible carbon dioxide above the old density ceiling', () => {
    const pressurePa = 8_000_000;
    const lowerPressurePa = 7_000_000;
    const high = read({ co2: 1 }, pressurePa);
    const low = read({ co2: 1 }, lowerPressurePa);
    const ratio = co2Density(temperatureK, pressurePa) / co2Density(temperatureK, lowerPressurePa);
    expect(high.current.parts.wind[0] / low.current.parts.wind[0]).toBeCloseTo(ratio, 2);
  });

  it('raises the sea under low pressure from the same weather as the wind', () => {
    const dir: Parameters<typeof waterAt>[1]['dir'] = [1, 0, 0];
    const surge = (pressureAnomalyPa: number) => waterAt({
      ...ocean,
      surfaceAt: () => succeeded({ ...ocean.climateAt(dir), pressureAnomalyPa, windEastMS: 0 }),
    }, { dir, footprintM: 10 }, 0n);
    const low = surge(-1000), high = surge(1000);
    expect(low.ok && high.ok).toBe(true);
    if (!low.ok || !high.ok) return;
    expect(low.value.level.stormSurgeM).toBeCloseTo(0.1, 2);
    expect(high.value.level.stormSurgeM).toBeCloseTo(-0.1, 2);
  });
});
