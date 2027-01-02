import { expect, it } from 'vitest';
import { unmetCausesForDesign } from '../../../../../src/makers/shared/particles/bases';
import { resuspendedSourceOf, settledMatterAt } from '../../../../../src/makers/shared/particles/settled';
import type { ParticlePlaceCauses, Vector3Mps } from '../../../../../src/makers/shared/particles/types';
import { steps } from '../../../../../src/universe/time/clock';
import { makeSource } from './source';

it('uses only tangential wind for shear at birth, while settled, and during resuspension', () => {
  const snow = makeSource('snow', { peakRatePerS: 6000 });
  const after = steps(6 * 3600);
  const bed = settledMatterAt(snow, after);
  for (const windMps of [[0, 0, 30], [30, 0, 0]] as Vector3Mps[]) {
    const source = { ...snow, wind: { ...snow.wind, referenceWindMps: windMps } };
    const place: ParticlePlaceCauses = { windMps, fluidDensityKgM3: source.fluidDensityKgM3, gravityMps2: source.gravityMps2,
      temperatureK: 265, rainMmPerHour: 1, relativeHumidity: 1, surfaceExcessK: 0, waterDepthM: 0,
      brokenGroundShare: 0, canopyShare: 0, daylight: true, imaginedLife: false };
    const reasons = unmetCausesForDesign({ domain: 'sheet', minWindFrictionMps: source.parts.body.resuspensionThresholdMps }, place);
    const blows = windMps[0] > 0;
    expect(reasons.length === 0).toBe(blows);
    expect(resuspendedSourceOf(source, bed) !== null).toBe(blows);
    expect(settledMatterAt(source, after).massKgPerM2 < bed.massKgPerM2).toBe(blows);
  }
});

it('counts only the emitting interval of a brief impact across a deposition window boundary', () => {
  const event = makeSource('ejecta', { epoch: steps(899.5), durationS: 1 });
  const first = settledMatterAt(event, steps(900));
  const final = settledMatterAt(event, steps(1800));
  expect(first.massKgPerM2).toBeGreaterThan(0);
  expect(final.massKgPerM2).toBeCloseTo(2 * first.massKgPerM2, 9);
});
