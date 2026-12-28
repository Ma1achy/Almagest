import { assert, expect, it } from 'vitest';
import { solveInside, SOLAR_SYSTEM_PRESETS } from '../../../../../src/makers/cosmos/interiors/face';
import { surfaceHeat } from '../../../../../src/makers/cosmos/interiors/heat';
import { giantStructure } from '../../../../../src/makers/cosmos/interiors/planets/envelope';
import { stellarStructure } from '../../../../../src/makers/cosmos/interiors/stars/structure';
import { stellarZones } from '../../../../../src/makers/cosmos/interiors/stars/zones';
import { blackHoleInside } from '../../../../../src/makers/cosmos/interiors/stars/black-hole';
import { neutronStarInside } from '../../../../../src/makers/cosmos/interiors/stars/neutron';
import { whiteDwarfInside } from '../../../../../src/makers/cosmos/interiors/stars/white-dwarf';
import { SUN_KG } from '../../../../../src/universe/systems/record';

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
