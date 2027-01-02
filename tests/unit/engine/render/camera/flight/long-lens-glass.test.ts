import { describe, expect, it } from 'vitest';
import { astronomicalUnitM, parsecM } from '../../../../../../src/core/physics/constants';
import {
  apertureForAngleM,
  apertureForPixelsM,
  DETAIL_FLOORS,
  detailReading,
  GLASS_PRESETS,
  glassFromSlider,
  glassResolution,
  rayleighRad,
} from '../../../../../../src/engine/render/camera/flight/lens/glass';

describe('Long-lens glass limits, aperture table and physical floors', () => {
  // source: docs/endless-zoom.md §3.9, showcase apertures for green light (0.55 um), 17.1 nm EUV and 1.3 mm radio
  it('matches the showcase apertures from nebula wisps to flare loops and coasts', () => {
    const cases = [
      { label: '0.01 pc wisp at 381 pc', angleRad: 0.01 / 381, um: 0.55, wantM: 0.0256, rel: 0.05 },
      { label: '100 au ionisation front at 381 pc', angleRad: (100 * astronomicalUnitM) / (381 * parsecM), um: 0.55, wantM: 0.53, rel: 0.2 },
      { label: '1000 km at 10 pc', angleRad: 1e6 / (10 * parsecM), um: 0.55, wantM: 207_000, rel: 0.02 },
      { label: '500 km continents at 3.62 pc', angleRad: 5e5 / (3.62 * parsecM), um: 0.55, wantM: 150_000, rel: 0.02 },
      { label: '67 km flare loop at 381 pc in 17.1 nm', angleRad: 67e3 / (381 * parsecM), um: 0.0171, wantM: 3_660_000, rel: 0.03 },
      { label: '67 km flare loop at 381 pc in green', angleRad: 67e3 / (381 * parsecM), um: 0.55, wantM: 118_000_000, rel: 0.03 },
      { label: '10 m coast at 3.62 pc', angleRad: 10 / (3.62 * parsecM), um: 0.55, wantM: 0.05 * astronomicalUnitM, rel: 0.05 },
      { label: 'black hole ring at 1.3 mm', angleRad: 1e-10, um: 1300, wantM: 15_860_000, rel: 0.05 },
    ];
    for (const c of cases) {
      const got = apertureForAngleM(c.angleRad, c.um);
      expect(Math.abs(got - c.wantM) / c.wantM, c.label).toBeLessThan(c.rel);
    }
  });

  it('keeps the continuous glass slider strictly monotonic in effective angular detail', () => {
    const focalPx = 1e12;
    let prevEff = Infinity;
    for (let i = 0; i <= 20; i++) {
      const setting = glassFromSlider(i / 20);
      const reading = glassResolution(focalPx, setting);
      expect(reading.ok).toBe(true);
      if (!reading.ok) continue;
      expect(reading.value.effectivePixelRad).toBeLessThanOrEqual(prevEff + 1e-24);
      prevEff = reading.value.effectivePixelRad;
    }
    expect(prevEff).toBeCloseTo(1 / focalPx, 24);
  });

  it('handles unlimited, enough, fixed telescope and array settings cleanly', () => {
    const focalPx = 1e9;
    const unlimited = glassResolution(focalPx, { preset: 'unlimited' });
    expect(unlimited.ok).toBe(true);
    if (unlimited.ok) {
      expect(unlimited.value.resolutionRad).toBe(0);
      expect(unlimited.value.glassLimited).toBe(false);
      expect(unlimited.value.effectivePixelRad).toBe(1 / focalPx);
    }

    const enough = glassResolution(focalPx, { preset: 'enough' });
    expect(enough.ok).toBe(true);
    if (enough.ok) {
      expect(enough.value.apertureM).toBeCloseTo(apertureForPixelsM(focalPx), 6);
      expect(enough.value.resolutionPx).toBeCloseTo(2, 9);
      expect(enough.value.glassLimited).toBe(false);
    }

    const eye = glassResolution(focalPx, { preset: 'eye' });
    expect(eye.ok).toBe(true);
    if (eye.ok) {
      expect(eye.value.apertureM).toBe(GLASS_PRESETS.eye.apertureM);
      expect(eye.value.glassLimited).toBe(true);
      expect(eye.value.diffractionRad).toBeCloseTo(rayleighRad(0.55, 0.007), 12);
      expect(eye.value.effectivePixelRad).toBeGreaterThan(1 / focalPx);
    }

    const array = glassResolution(focalPx, { preset: 'array', apertureM: 150_000, fillShare: 1e-4 });
    expect(array.ok).toBe(true);
    if (array.ok) {
      expect(array.value.collectingAreaM2).toBeCloseTo((Math.PI / 4) * 1e-4 * 150_000 ** 2, 1);
    }
  });

  it('flags physical detail floors with "nothing smaller here" and rejects invalid settings', () => {
    const unlimited = glassResolution(1e16, { preset: 'unlimited' });
    expect(unlimited.ok).toBe(true);
    if (!unlimited.ok) return;
    const coronaBelow = detailReading(300 * parsecM, 1e16, 'corona', unlimited.value);
    expect(coronaBelow.belowFloor).toBe(true);
    expect(coronaBelow.note).toBe('nothing smaller here');
    expect(coronaBelow.floorM).toBe(DETAIL_FLOORS.corona.floorM);

    const wideUnlimited = glassResolution(1e13, { preset: 'unlimited' });
    expect(wideUnlimited.ok).toBe(true);
    if (!wideUnlimited.ok) return;
    const coronaAbove = detailReading(300 * parsecM, 1e13, 'corona', wideUnlimited.value);
    expect(coronaAbove.belowFloor).toBe(false);
    expect(coronaAbove.note).toBeUndefined();

    const bad = glassResolution(1000, { preset: 'space', apertureM: -1 });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.kind).toBe('invalid-glass');
  });
});
