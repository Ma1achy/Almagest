import { expect, it } from 'vitest';
import { tidalFluxWm2 } from '../../../../../src/core/physics/orbits/tides';
import { surfaceHeat } from '../../../../../src/makers/cosmos/interiors/heat';
import { SOLAR_SYSTEM_PRESETS } from '../../../../../src/makers/cosmos/interiors/presets';

const io = { ...SOLAR_SYSTEM_PRESETS.io!, id: 'dry', radiusM: 1821600 };
const europa = { ...SOLAR_SYSTEM_PRESETS.europa!, id: 'wet', radiusM: 1560800 };
// source: JPL satellite physical and mean orbital parameters. Assumed ice inventory for a porous, differentiated interior.
const enceladus = {
  ...europa, id: 'porous', radiusM: 252100, massKg: 1.08022e20, waterShare: 0.3, ironShare: 0.1, surfaceWarmthK: 75,
  tidalOrbit: { hostMassKg: 5.6834e26, semiMajorAxisM: 2.38e8, eccentricity: 0.0047 },
};

it('matches the reference heat budgets without identifying moons by name', () => {
  // source: Io heat flow ~2.5 W/m² (Veeder et al. 1994), Europa estimate ~50 mW/m² (Hussmann et al. 2002).
  expect(surfaceHeat(io).tidalFluxWm2).toBeCloseTo(2.5, 1);
  expect(Math.abs(surfaceHeat(europa).tidalFluxWm2 - 0.05)).toBeLessThan(0.02);
  // source: Howett et al. 2011, Cassini CIRS south polar power 15.8 ± 3.1 GW.
  expect(Math.abs(surfaceHeat(enceladus).tidalW / 1e9 - 15.8)).toBeLessThan(3.1);
});

it('loses the ocean or melt enhancement when eccentricity cannot sustain it', () => {
  for (const moon of [io, europa, enceladus]) {
    const orbit = moon.tidalOrbit!;
    const heat = (eccentricity: number) => surfaceHeat({ ...moon, tidalOrbit: { ...orbit, eccentricity } }).tidalW;
    expect(heat(0)).toBe(0);
    expect(heat(orbit.eccentricity / 10)).toBeLessThan(heat(orbit.eccentricity) / 100);
    expect(surfaceHeat({ ...moon, tidalPowerW: 0 }).tidalW).toBe(0);
  }
});

it('keeps a compressed icy moon on the solid-core heating branch', () => {
  const massKg = 3e23;
  const orbit = { hostMassKg: 2e27, semiMajorAxisM: 5e8, eccentricity: .01 };
  const flux = (densityKgM3: number) => tidalFluxWm2({
    massKg, radiusM: Math.cbrt(3 * massKg / (4 * Math.PI * densityKgM3)),
    waterShare: .55, ironShare: .15, surfaceWarmthK: 100,
  }, orbit);

  const before = flux(1800), after = flux(1980);
  expect(after).toBeGreaterThan(0);
  expect(after / before).toBeCloseTo(1, 2);
});
