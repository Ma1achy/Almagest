import { describe, it, expect } from 'vitest';
import { makeSource } from './source';
import { SECOND, filmMoment, YEAR_S, steps } from '../../../../../src/universe/time/clock';
import { activeParticleWindow } from '../../../../../src/makers/shared/particles/window';
import { inspectParticle } from '../../../../../src/engine/simulate/particles/inspect';
import { PARTICLE_DESIGNS } from '../../../../../src/makers/shared/particles/designs';
import { settledMatterAt, resuspendedSourceOf, splashSourceOf } from '../../../../../src/makers/shared/particles/settled';
import type { ParticleSourceRecord } from '../../../../../src/makers/shared/particles/types';
import { validateParticleSource } from '../../../../../src/makers/shared/particles/validate';

describe('each a function of birth and clock', () => {
  it('gives identical bits when jumped to, played forward or backward, and at 30 vs 240 fps', () => {
    const devil = makeSource('dust-devil', { peakRatePerS: 200 });
    const start = 1000n * SECOND;
    const targetMoment = filmMoment(start, 45, 1 / 30);

    const win = activeParticleWindow(devil, targetMoment);
    expect(win.ok).toBe(true);
    if (!win.ok) return;
    const probeNumber = win.value.firstNumber + BigInt(Math.floor(win.value.candidateCount * 0.6));

    const jumped = inspectParticle(devil, probeNumber, targetMoment);
    expect(jumped.ok).toBe(true);

    for (let f = 0; f <= 45; f++) {
      void inspectParticle(devil, probeNumber, filmMoment(start, f, 1 / 30));
    }
    const played30 = inspectParticle(devil, probeNumber, filmMoment(start, 45, 1 / 30));

    for (let f = 0; f <= 360; f += 17) {
      void inspectParticle(devil, probeNumber, filmMoment(start, f, 1 / 240));
    }
    const played240 = inspectParticle(devil, probeNumber, filmMoment(start, 360, 1 / 240));

    for (let f = 60; f >= 45; f--) {
      void inspectParticle(devil, probeNumber, filmMoment(start, f, 1 / 30));
    }
    const playedBackwards = inspectParticle(devil, probeNumber, targetMoment);

    expect(played30).toEqual(jumped);
    expect(played240).toEqual(jumped);
    expect(playedBackwards).toEqual(jumped);
  });

  it('preserves millisecond accuracy 30 million years from clock zero without float time drift', () => {
    const rain = makeSource('rain', { peakRatePerS: 500 });
    const deepFuture = BigInt(30_000_000) * BigInt(YEAR_S) * SECOND;
    const tenMsLater = deepFuture + steps(0.01);

    const win = activeParticleWindow(rain, deepFuture);
    expect(win.ok).toBe(true);
    if (!win.ok) return;

    let checked = 0;
    for (let n = win.value.endNumber - 50n; n < win.value.endNumber; n++) {
      const a = inspectParticle(rain, n, deepFuture);
      const b = inspectParticle(rain, n, tenMsLater);
      if (a.ok && b.ok && a.value.status === 'alive' && b.value.status === 'alive') {
        expect(b.value.ageS - a.value.ageS).toBeCloseTo(0.01, 4);
        expect(b.value.positionM[2]).toBeLessThan(a.value.positionM[2]);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('works out active particle numbers without search: outside [firstNumber, endNumber) none lives', () => {
    const sparks = makeSource('sparks', { peakRatePerS: 80 });
    const now = 500n * SECOND;
    const win = activeParticleWindow(sparks, now);
    expect(win.ok).toBe(true);
    if (!win.ok) return;

    for (let before = win.value.firstNumber - 25n; before < win.value.firstNumber; before++) {
      const res = inspectParticle(sparks, before, now);
      expect(res.ok).toBe(true);
      if (res.ok) expect(res.value.status).not.toBe('alive');
    }
    for (let after = win.value.endNumber; after < win.value.endNumber + 25n; after++) {
      const res = inspectParticle(sparks, after, now);
      expect(res.ok).toBe(true);
      if (res.ok) expect(res.value.status).toBe('unborn');
    }
  });

  it('solves ring grains in closed-form Hill / Clohessy-Wiltshire orbit, comet dust under light pressure, and rising bubbles ending at water', () => {
    const ring = makeSource('ring-grains', { originM: [1000, 0, 0] });
    const omega = ring.parts.forces.orbitRadPerS;
    const halfOrbit = steps(Math.PI / omega);
    const winRing = activeParticleWindow(ring, halfOrbit);
    expect(winRing.ok).toBe(true);
    if (winRing.ok) {
      const grain = inspectParticle(ring, winRing.value.endNumber - 5n, halfOrbit);
      expect(grain.ok).toBe(true);
      if (grain.ok) {
        expect(grain.value.solver).toBe('closed-orbit');
        expect(grain.value.workSteps).toBe(1);
      }
    }

    const comet = makeSource('comet-dust', { originM: [0, 0, 0] });
    const cometNoLight = makeSource('comet-dust', {
      originM: [0, 0, 0],
      parts: {
        ...PARTICLE_DESIGNS['comet-dust']!.parts,
        forces: { ...PARTICLE_DESIGNS['comet-dust']!.parts.forces, lightAccelerationMps2: [0, 0, 0] },
      },
    });
    const tComet = 600n * SECOND;
    const winComet = activeParticleWindow(comet, tComet);
    expect(winComet.ok).toBe(true);
    if (winComet.ok) {
      let pushedAntisolar = 0;
      for (let k = 1n; k <= 20n; k++) {
        const num = winComet.value.endNumber - k * (500n * 120n);
        const withLight = inspectParticle(comet, num, tComet);
        const withoutLight = inspectParticle(cometNoLight, num, tComet);
        if (withLight.ok && withoutLight.ok && withLight.value.status === 'alive') {
          expect(withLight.value.solver).toBe('closed-ballistic');
          const age = withLight.value.ageS;
          const expectedPushM = 0.5 * 0.0052 * age * age;
          expect(withLight.value.positionM[0] - withoutLight.value.positionM[0]).toBeCloseTo(expectedPushM, 1);
          pushedAntisolar++;
        }
      }
      expect(pushedAntisolar).toBeGreaterThan(5);
    }

    const bubbles = makeSource('bubbles', {
      originM: [0, 0, -1.2],
      wind: { referenceWindMps: [0.08, 0.02, 0], gustAmplitudeMps: 0.015, roughnessLengthM: 0 },
      surface: { groundHeightAtOriginM: -10, groundSlopeX: 0, groundSlopeY: 0, waterLevelM: 0 },
    });
    const tBubbles = 40n * SECOND;
    const winBub = activeParticleWindow(bubbles, tBubbles);
    expect(winBub.ok).toBe(true);
    if (winBub.ok) {
      let poppedAtSurface = 0;
      let risingUnderwater = 0;
      for (let n = winBub.value.firstNumber; n < winBub.value.endNumber; n += 15n) {
        const bub = inspectParticle(bubbles, n, tBubbles);
        if (!bub.ok) continue;
        if (bub.value.status === 'ended-by-water') {
          expect(bub.value.positionM[2]).toBeCloseTo(0, 4);
          poppedAtSurface++;
        } else if (bub.value.status === 'alive') {
          expect(bub.value.positionM[2]).toBeLessThan(0);
          expect(bub.value.velocityMps[2]).toBeGreaterThan(0);
          risingUnderwater++;
        }
      }
      expect(poppedAtSurface).toBeGreaterThan(5);
      expect(risingUnderwater).toBeGreaterThan(5);
    }
  });

  it('accumulates settled snow where it fell, melts above freezing, and derives splash and drifting child sources', () => {
    const snow = makeSource('snow', { peakRatePerS: 6000 });
    const afterStorm = steps(6 * 3600);
    const coldBed = settledMatterAt(snow, afterStorm, { ambientTemperatureK: 265 });
    expect(coldBed.massKgPerM2).toBeGreaterThan(0.05);
    expect(coldBed.thicknessM).toBeGreaterThan(0.0004);
    expect(coldBed.driftOffsetM[0]).toBeGreaterThan(0);

    const warmBed = settledMatterAt(snow, afterStorm, { ambientTemperatureK: 288 });
    expect(warmBed.massKgPerM2).toBeLessThan(coldBed.massKgPerM2);

    const galeSnow: ParticleSourceRecord = {
      ...snow,
      wind: { referenceWindMps: [16, 0, 0], gustAmplitudeMps: 3, roughnessLengthM: 0.02 },
    };
    const drifting = resuspendedSourceOf(galeSnow, coldBed);
    expect(drifting).not.toBeNull();
    expect(validateParticleSource(drifting!).ok).toBe(true);

    const rain = makeSource('rain');
    const splash = splashSourceOf(rain);
    expect(splash).not.toBeNull();
    expect(splash!.address).toBe(`${rain.address}/splash`);
    expect(validateParticleSource(splash!).ok).toBe(true);
  });
});
