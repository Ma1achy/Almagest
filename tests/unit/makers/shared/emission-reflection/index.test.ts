import { NU_MIN, nuOfUm } from '../../../../../src/core/physics/light/spectrum-domain';
import { gives, takes } from '../../../../../src/makers/shared/emission-reflection/face';
import { assert, expect, it } from 'vitest';
import { steps } from '../../../../../src/universe/time/clock';
import { bandFromHz, LIGHT_SPEED_M_S } from '../../../../../src/makers/shared/emission-reflection/bands';
import { inspectPointerSpectrum } from '../../../../../src/makers/shared/emission-reflection/inspect/pointer';
import { twelveBandRow } from '../../../../../src/makers/shared/emission-reflection/inspect/matrix';
import { sampleGalaxy } from '../../../../../src/makers/shared/emission-reflection/samples/galaxy';
import { datedShare, solveRetardedDirect } from '../../../../../src/makers/shared/emission-reflection/sources/travel';

it('uses the emission time for the peak of a dated light', () => {
  const peak = steps(1);
  const light = solveRetardedDirect([0, 0, 0], steps(2), () => [0, LIGHT_SPEED_M_S, 0]);
  expect(light.emittedMoment).toBe(peak);
  expect(datedShare(light.emittedMoment, { start: 0n, peak, end: steps(2) })).toBe(1);
});

it('reports the same spectrum from a galaxy record and its address', () => {
  const address = 'sample:galaxy:spiral';
  const sample = sampleGalaxy(address, 'spiral', 7);
  assert.isTrue(sample.ok);
  const spectrum = inspectPointerSpectrum(sample.value, 0n);
  const row = twelveBandRow(address, 0n, { seed: 7 });
  assert.isTrue(spectrum.ok);
  assert.isTrue(row.ok);
  expect(row.value.bandsWatts).toEqual(Object.fromEntries(spectrum.value.bands.map(slot => [slot.bandId, slot.totalWatts])));
});

it('reflects sub-plasma radio waves and emits visible shock lines', () => {
  const radio = bandFromHz(NU_MIN, 2 * NU_MIN);
  assert.isTrue(radio.ok);
  const reflected = takes('sample:gas:ionised', radio.value);
  assert.isTrue(reflected.ok);
  expect(reflected.value.reflected).toBe(1);
  expect(reflected.value.letThrough).toBe(0);
  const visible = bandFromHz(nuOfUm(0.75), nuOfUm(0.38));
  assert.isTrue(visible.ok);
  const shock = gives('sample:gas:shocked', 0n, visible.value);
  assert.isTrue(shock.ok);
  expect(shock.value.totalWatts).toBeGreaterThan(0);
});
