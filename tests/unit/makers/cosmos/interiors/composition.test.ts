import { expect, it } from 'vitest';
import { insideAtDepth, SOLAR_SYSTEM_PRESETS, solveInside } from '../../../../../src/makers/cosmos/interiors/face';
import { EARTH_KG, EARTH_M } from '../../../../../src/universe/systems/record';
import { inventory } from '../../../../../src/universe/elements';

it('uses iron rather than a silicate mantle and radiogenic heating for an all-iron world', () => {
  const input = { ...SOLAR_SYSTEM_PRESETS.earth!, ironShare: 1, waterShare: 0 };
  const solved = solveInside(input);
  expect(solved.ok).toBe(true);
  if (!solved.ok) return;
  expect(solved.value.heat.radiogenicW).toBe(0);
  expect(solved.value.zones.every(zone => zone.matter === 'iron' && zone.elements.Fe === 1)).toBe(true);
  expect(solved.value.zones.at(-1)?.outerRadiusM).toBe(solved.value.shape.meanRadiusM);
});

it('finds deep high-pressure ice in a frozen shell without requiring a liquid ocean', () => {
  const solved = solveInside({
    ...SOLAR_SYSTEM_PRESETS.earth!, massKg: EARTH_KG, radiusM: EARTH_M,
    ironShare: 0, waterShare: 1, surfaceWarmthK: 35, ageGyr: 60,
  });
  expect(solved.ok).toBe(true);
  if (!solved.ok) return;
  expect(solved.value.zones.some(zone => zone.matter === 'water-ocean')).toBe(false);
  expect(insideAtDepth(solved.value, 0)).toMatchObject({ ok: true, value: { matter: 'ice-ih' } });
  expect(insideAtDepth(solved.value, EARTH_M / 2)).toMatchObject({ ok: true, value: { matter: 'high-pressure-ice' } });
});

it('solves a carbon-dominated solid as carbon, under a graphite crust', () => {
  const input = { ...SOLAR_SYSTEM_PRESETS.earth!, ironShare: 0, waterShare: 0, elements: inventory(e => Number(e === 'C')) };
  const solved = solveInside(input);
  expect(solved.ok).toBe(true);
  if (!solved.ok) return;
  expect(solved.value.zones.map(zone => zone.mineral)).toEqual(['diamond', 'graphite']);
  expect(solved.value.heat.tectonicRegime).toBe('stagnant-lid');
});
