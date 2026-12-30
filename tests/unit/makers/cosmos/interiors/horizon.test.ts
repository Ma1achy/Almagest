import { expect, it } from 'vitest';
import { insideAtDepth, SOLAR_SYSTEM_PRESETS } from '../../../../../src/makers/cosmos/interiors/face';
import { placesInside } from '../../../../../src/makers/cosmos/interiors/places/places';
import { blackHoleInside } from '../../../../../src/makers/cosmos/interiors/stars/black-hole';

it('reports Schwarzschild vacuum from the horizon to the singularity without static fluid readings', () => {
  const input = SOLAR_SYSTEM_PRESETS['black-hole']!;
  const interior = blackHoleInside(input);
  const radius = interior.shape.meanRadiusM;
  expect(interior.grid.count).toBe(0);
  expect(interior.zones[0]).toMatchObject({ meanDensityKgM3: 0, massShare: 0 });
  expect(placesInside(interior)).toEqual({ ok: true, value: [] });
  const horizon = insideAtDepth(interior, 0);
  expect(horizon).toMatchObject({
    ok: true, value: {
      warmthK: null, pullMs2: null, pressurePa: 0, densityKgM3: 0,
      spacetime: { kind: 'schwarzschild-vacuum', massParameterKg: input.massKg },
    },
  });
  const inner = insideAtDepth(interior, radius / 2);
  expect(inner).toMatchObject({
    ok: true, value: {
      pressurePa: 0, densityKgM3: 0,
      spacetime: { kind: 'schwarzschild-vacuum' },
    },
  });
  if (horizon.ok && horizon.value.spacetime?.kind === 'schwarzschild-vacuum'
      && inner.ok && inner.value.spacetime?.kind === 'schwarzschild-vacuum') {
    const atHorizon = horizon.value.spacetime.curvaturePerM4;
    expect(atHorizon / (12 / radius ** 4)).toBeCloseTo(1, 14);
    expect(inner.value.spacetime.curvaturePerM4 / atHorizon).toBeCloseTo(64, 12);
  }
  expect(insideAtDepth(interior, radius)).toMatchObject({
    ok: true, value: {
      phase: null, pressurePa: null, densityKgM3: null,
      spacetime: { kind: 'schwarzschild-singularity', massParameterKg: input.massKg },
    },
  });
});
