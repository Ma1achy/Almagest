import { assert, expect, it } from 'vitest';
import { pureWaterCanBeLiquid } from '../../../../../src/core/physics/matter/water-phase';
import { solveInside, SOLAR_SYSTEM_PRESETS } from '../../../../../src/makers/cosmos/interiors/face';
import { surfaceHeat } from '../../../../../src/makers/cosmos/interiors/heat';
import { giantStructure } from '../../../../../src/makers/cosmos/interiors/planets/envelope';
import { stellarStructure } from '../../../../../src/makers/cosmos/interiors/stars/structure';
import { stellarZones } from '../../../../../src/makers/cosmos/interiors/stars/zones';
import { blackHoleInside } from '../../../../../src/makers/cosmos/interiors/stars/black-hole';
import { neutronStarInside } from '../../../../../src/makers/cosmos/interiors/stars/neutron';
import { whiteDwarfInside } from '../../../../../src/makers/cosmos/interiors/stars/white-dwarf';
import { SUN_KG } from '../../../../../src/universe/systems/record';

it('opens the water-assisted lid only over an ocean, open or under its ice', () => {
  const earth = SOLAR_SYSTEM_PRESETS.earth;
  assert.isDefined(earth);
  const regimeAt = (surfaceWarmthK: number, surfacePressurePa: number) =>
    surfaceHeat({ ...earth, surfaceWarmthK, surfacePressurePa }).tectonicRegime;

  // source: IAPWS saturation and melting curves, pure water at 1 atm and under compression.
  expect(regimeAt(40, 101325)).toBe('stagnant-lid');
  expect(regimeAt(250, 101325)).toBe('mobile-lid');
  expect(regimeAt(273.16, 101325)).toBe('mobile-lid');
  expect(regimeAt(430, 101325)).toBe('stagnant-lid');
  expect(regimeAt(430, 1e6)).toBe('mobile-lid');
  expect(regimeAt(270, 50e6)).toBe('mobile-lid');
  expect(regimeAt(270, 1e9)).toBe('stagnant-lid');
  expect(regimeAt(430, 10e9)).toBe('stagnant-lid');
});

it('lets plates move by a chance that falls with the heat, and never start again once it has cooled past them', () => {
  const earth = SOLAR_SYSTEM_PRESETS.earth;
  assert.isDefined(earth);
  const moves = (seed: number, share: number, ageGyr: number) =>
    surfaceHeat({ ...earth, seed, radiusM: undefined, massKg: share * earth.massKg, ageGyr }).tectonicRegime === 'mobile-lid';
  const seeds = Array.from({ length: 400 }, (_, seed) => seed), part = (share: number, ageGyr: number) => seeds.filter(seed => moves(seed, share, ageGyr)).length / seeds.length;
  const shares = [0.055, 0.147, 0.3, 0.5, 1].map(share => part(share, 4.5));
  expect(shares).toEqual([...shares].sort((a, b) => a - b));
  expect(shares[0]).toBe(0);
  expect(shares[2]).toBeGreaterThan(0.4);
  expect(shares[2]).toBeLessThan(0.6);
  expect(shares[4]).toBe(1);
  for (const seed of seeds.slice(0, 60)) {
    const past = [1, 2, 3, 4.5, 7, 10].map(age => moves(seed, 0.3, age));
    expect(past, String(seed)).toEqual([...past].sort((a, b) => Number(b) - Number(a)));
  }
});

it('locates the water and ice boundaries at the IAPWS check points', () => {
  // source: IAPWS R14-08(2011), table 1, ice Ih, III, V, VI and VII melting pressures in Pa.
  expect(pureWaterCanBeLiquid(260, 138.268e6 - 1e3)).toBe(false);
  expect(pureWaterCanBeLiquid(260, 138.268e6 + 1e3)).toBe(true);
  for (const [temperatureK, pressurePa] of [[254, 268.685e6], [265, 479.640e6], [320, 1356.76e6], [550, 6308.71e6]] as const) {
    expect(pureWaterCanBeLiquid(temperatureK, pressurePa - 1e4)).toBe(true);
    expect(pureWaterCanBeLiquid(temperatureK, pressurePa + 1e4)).toBe(false);
  }
});

it('uses greybody emission for the cooling power of a cold Schwarzschild hole', () => {
  const input = SOLAR_SYSTEM_PRESETS['black-hole'];
  assert.isDefined(input);
  // source: Page 1976, Phys. Rev. D 13, 198, Table I; photon and graviton power at ten solar masses.
  const referenceWatts = 1.629e-30;
  const ten = blackHoleInside(input);
  const twenty = blackHoleInside({ ...input, massKg: input.massKg * 2 });
  expect(ten.heat.primordialCoolingW / referenceWatts).toBeCloseTo(1, 3);
  expect(ten.heat.surfaceOutflowW / twenty.heat.surfaceOutflowW).toBeCloseTo(4, 10);
});

it('carries the heat of each planet and the burning shells of the Sun into the profile', () => {
  for (const input of Object.values(SOLAR_SYSTEM_PRESETS)) {
    if (input.remnant) continue;
    const solved = solveInside(input);
    assert.isTrue(solved.ok);
    if (input.isStar) {
      const structure = stellarStructure(input);
      expect(solved.value.zones).toEqual(stellarZones(input, structure).zones);
    } else {
      const structure = ['rocky', 'icy'].includes(solved.value.bodyClass) ? surfaceHeat(input) : giantStructure(input);
      expect(solved.value.heat.surfaceOutflowW).toBe(structure.surfaceOutflowW);
    }
  }
});

it('preserves each remnant grid and its cooling age', () => {
  for (const input of Object.values(SOLAR_SYSTEM_PRESETS)) {
    if (!input.remnant) continue;
    const { kind, coolingAgeGyr } = input.remnant;
    const profile = kind === 'black hole' ? blackHoleInside(input)
      : kind === 'neutron star' ? neutronStarInside(input, coolingAgeGyr)
      : whiteDwarfInside(input, input.massKg / SUN_KG, coolingAgeGyr);
    expect(solveInside(input)).toEqual({ ok: true, value: profile });
  }
});
