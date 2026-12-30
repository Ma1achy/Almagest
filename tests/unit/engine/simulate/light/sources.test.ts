import { describe, it, expect } from 'vitest';
import { nuOfUm, nuOfEv, NU_MIN, NU_MAX } from '../../../../../src/core/physics/light/spectrum/domain';
import { defaultParams } from '../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { lightFor } from '../../../../../src/makers/cosmos/galaxy/physics/galaxy-model';
import { galaxySpectrum, bandPower } from '../../../../../src/makers/cosmos/galaxy/physics/spectrum/galaxy';
import {
  TWELVE_BANDS,
  bandFromHz,
  sayLightFault,
  bandFromEv,
  familyTwelveBandMatrix,
  FAMILY_IDS,
  bandByName,
  DIRECTION_CLASSES,
  type EmissionPart,
  type DirectionClass,
  buildGivesReading,
  directionalIntensityWPerSr,
  gives,
  takes,
} from '../../../../../src/makers/shared/light/index';
import { townEmitter } from '../../../../../src/makers/shared/light/adapters/emit';
import { steps } from '../../../../../src/universe/time/clock';
import { integrateOverSphere } from './radiation';

describe('existing spectrum domain and gasless galaxy faults mended', () => {
  it('evaluates gasless ellipticals without crashing or NaN and scales LMXBs with stellar mass', () => {
    const nus = [nuOfUm(0.55), nuOfEv(5000)];
    const smallElliptical = defaultParams({
      seed: 101,
      bulge: 0.95,
      arms: 0,
      armStrength: 0,
      dust: 0,
      nDustEmit: 0,
      knots: 0,
      gasFraction: 0,
      starFormationRate: 0,
    });
    smallElliptical.intrinsicLum1e6LsunR = lightFor(smallElliptical, 2e10) / 1e6;

    const giantElliptical = {
      ...smallElliptical,
      intrinsicLum1e6LsunR: lightFor(smallElliptical, 2e11) / 1e6,
    };

    const sSmall = galaxySpectrum(smallElliptical, nus);
    const sGiant = galaxySpectrum(giantElliptical, nus);

    expect(Number.isFinite(sSmall.power.stars[0]!)).toBe(true);
    expect(sSmall.power.stars[0]!).toBeGreaterThan(0);
    expect(sSmall.power.dust[0]!).toBe(0);
    expect(sSmall.power.pion[0]!).toBe(0);

    const xSmall = bandPower(sSmall, ['binaries'], nuOfUm(0.55), nuOfEv(5000));
    const xGiant = bandPower(sGiant, ['binaries'], nuOfUm(0.55), nuOfEv(5000));
    expect(xGiant / xSmall).toBeCloseTo(10, 1);
  });
});

describe('bands, face contract and 16-family x 12-band audit', () => {
  it('partitions 100 Hz to 1e20 eV cleanly across TWELVE_BANDS and rejects out-of-domain ranges as Result', () => {
    expect(TWELVE_BANDS).toHaveLength(12);
    const sorted = [...TWELVE_BANDS].sort((a, b) => a.nuLoHz - b.nuLoHz);
    expect(sorted[0]!.nuLoHz).toBeCloseTo(NU_MIN, 6);
    expect(sorted[sorted.length - 1]!.nuHiHz).toBeCloseTo(NU_MAX, -20);
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i]!.nuLoHz).toBeCloseTo(sorted[i - 1]!.nuHiHz, 4);
    }

    const tooLow = bandFromHz(10, 500);
    expect(tooLow.ok).toBe(false);
    if (!tooLow.ok) {
      expect(tooLow.error.kind).toBe('band-out-of-domain');
      expect(sayLightFault(tooLow.error)).toContain('100 Hz');
    }

    const tooHigh = bandFromEv(1e18, 1e22);
    expect(tooHigh.ok).toBe(false);
    if (!tooHigh.ok) expect(tooHigh.error.kind).toBe('band-out-of-domain');

    const inverted = bandFromHz(1e12, 1e10);
    expect(inverted.ok).toBe(false);
    if (!inverted.ok) expect(inverted.error.kind).toBe('bad-band-range');
  });

  it('answers gives and takes across all 16 families x 12 bands with zero silent zeros and exact share partitions', () => {
    const matrix = familyTwelveBandMatrix(steps(1000), 7);
    expect(matrix.ok).toBe(true);
    if (!matrix.ok) return;
    expect(matrix.value).toHaveLength(FAMILY_IDS.length * TWELVE_BANDS.length);

    let darkCount = 0;
    let shiningCount = 0;
    for (const cell of matrix.value) {
      expect(Number.isFinite(cell.totalWatts)).toBe(true);
      expect(cell.totalWatts).toBeGreaterThanOrEqual(0);
      if (cell.totalWatts === 0) {
        darkCount++;
        expect(cell.status).toBe('dark');
        expect(cell.explanation.startsWith('Dark, because ')).toBe(true);
      } else {
        shiningCount++;
        expect(cell.status).toBe('shining');
        expect(cell.explanation.length).toBeGreaterThan(5);
      }
      for (const s of [cell.reflected, cell.letThrough, cell.swallowed, cell.spread]) {
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThanOrEqual(1);
      }
      expect(cell.reflected + cell.letThrough + cell.swallowed + cell.spread).toBeCloseTo(1, 9);
      expect(cell.source.length).toBeGreaterThan(3);
    }
    expect(darkCount).toBeGreaterThan(10);
    expect(shiningCount).toBeGreaterThan(100);
  });

  it('conserves totalWatts over 4*pi steradians for every direction class', () => {
    const vis = bandByName('visible');
    expect(vis.ok).toBe(true);
    if (!vis.ok) return;

    for (const dirClass of DIRECTION_CLASSES) {
      const part: EmissionPart = {
        name: `test-${dirClass}`,
        family: 'ships',
        mechanism: 'unit sphere test',
        direction: dirClass as DirectionClass,
        watts: 100,
        axis: [0, 0, 1],
        halfAngleRad: 0.35,
        bipolar: true,
        basis: 'theory',
        source: 'unit test',
      };
      const reading = buildGivesReading({
        address: `test:${dirClass}`,
        family: 'ships',
        band: vis.value,
        moment: 0n,
        areaM2: 1,
        parts: [part],
      });
      expect(reading.ok).toBe(true);
      if (!reading.ok) continue;

      const integrated = integrateOverSphere(d =>
        directionalIntensityWPerSr(reading.value, d, {
          sunDir: [1, 0, 0],
          surfaceNormal: [0, 0, 1],
          discPole: [0, 0, 1],
          beamAxis: [0, 0, 1],
          beamHalfAngleRad: 0.35,
          bipolarBeam: true,
        }),
      );
      expect(Math.abs(integrated - 100) / 100, dirClass).toBeLessThan(0.02);
    }
  });

  it('explains dark states explicitly for unfed black holes, airless skies, empty towns and voids', () => {
    const vis = bandByName('visible');
    const gamma = bandByName('gamma');
    expect(vis.ok && gamma.ok).toBe(true);
    if (!vis.ok || !gamma.ok) return;

    const hole = gives('sample:hole:quiet', 0n, vis.value);
    expect(hole.ok).toBe(true);
    if (hole.ok) {
      expect(hole.value.totalWatts).toBe(0);
      expect(hole.value.darkBecause).toMatch(/^Dark, because .*Hawking/);
    }
    const holeTake = takes('sample:hole:quiet', 0n, vis.value);
    expect(holeTake.ok && holeTake.value.swallowed).toBe(1);

    const emptyTown = gives(townEmitter({ address: 'town:ghost', areaM2: 1e5, population: 0, ambientTemperatureK: 250 }), 0n, vis.value);
    expect(emptyTown.ok && emptyTown.value.darkBecause).toMatch(/^Dark, because no settlement/);

    const voidGamma = gives('sample:web:void', 0n, gamma.value);
    expect(voidGamma.ok && voidGamma.value.darkBecause).toMatch(/^Dark, because cosmic void/);
  });
});
