import { describe, it, expect } from 'vitest';
import { PARTICLE_DESIGNS } from '../../../../../src/makers/shared/particles/designs';
import { validateParticleDesign, validateParticleSource, MAX_PARTICLE_GRID_STEPS } from '../../../../../src/makers/shared/particles/validate';
import { varyParticleDesign, lendParticlePart, blendParticleDesigns, checkDesignCauses, matchingParticleDesigns } from '../../../../../src/makers/shared/particles/bases';
import type { ParticlePlaceCauses, ParticleParts } from '../../../../../src/makers/shared/particles/types';
import { ASTROPHAGE_PARTICLE } from '../../../../../src/makers/life/star-life/flight/particles';
import { makeSource } from './source';
import { ASTROPHAGE_IN_CLOUDS } from '../../../../../src/makers/life/star-life/growth/in-clouds';
import { activeParticleWindow } from '../../../../../src/makers/shared/particles/window';
import { SECOND, steps } from '../../../../../src/universe/time/clock';
import { inspectParticle } from '../../../../../src/engine/simulate/particles/inspect';
import type { Result } from '../../../../../src/core/result';
import { type ParticleFault, describeParticleFault } from '../../../../../src/makers/shared/particles/faults';
import { planParticleWork } from '../../../../../src/engine/simulate/particles/work';
import { particlesOf } from '../../../../../src/ui/inspect/particles.dev';

describe('particle designs', () => {
  it('knows every design by its record, and each stands its checks', () => {
    expect(Object.keys(PARTICLE_DESIGNS)).toHaveLength(22);
    for (const design of Object.values(PARTICLE_DESIGNS)) expect(validateParticleDesign(design).ok, design.id).toBe(true);
  });

  it('varies, lends parts, and blends designs while keeping originals unchanged', () => {
    const snow = PARTICLE_DESIGNS.snow!;
    const snapshot = JSON.stringify(snow);

    const varied = varyParticleDesign(snow, 777, 'alpine-snow', 0.8);
    expect(varied.ok).toBe(true);
    expect(JSON.stringify(snow)).toBe(snapshot);
    if (varied.ok) {
      expect(varied.value.id).toBe('alpine-snow');
      expect(varied.value.derivedFrom).toBe('snow');
      expect(varied.value.parts.body.terminalSpeedMps).toBeGreaterThanOrEqual(snow.ranges.terminalSpeedMps[0]);
      expect(varied.value.parts.body.terminalSpeedMps).toBeLessThanOrEqual(snow.ranges.terminalSpeedMps[1]);
    }

    const lent = lendParticlePart(snow, PARTICLE_DESIGNS.fireflies!, 'optical', 'glowing-spores');
    expect(lent.ok).toBe(true);
    if (lent.ok) {
      expect(lent.value.parts.optical.periodicFlash).toBe(true);
      expect(lent.value.parts.body.settlesOnGround).toBe(true);
    }

    const blended = blendParticleDesigns(PARTICLE_DESIGNS.rain!, PARTICLE_DESIGNS.snow!, 0.5, 'sleet');
    expect(blended.ok).toBe(true);
    if (blended.ok) {
      expect(blended.value.parts.body.terminalSpeedMps).toBeCloseTo(
        0.5 * (PARTICLE_DESIGNS.rain!.parts.body.terminalSpeedMps + snow.parts.body.terminalSpeedMps),
        6,
      );
    }
  });

  it('keeps Astrophage off until imaginedLife and dense CO2 quarry causes hold, and reads the one cell of star life, which sinks by its weight', () => {
    const astrophage = PARTICLE_DESIGNS.Astrophage!;
    expect(astrophage.credit).toContain('Andy Weir');
    expect(astrophage.parts.optical.emissionWavelengthUm).toBeCloseTo(25.984, 3);

    const quarryPlace: ParticlePlaceCauses = {
      fluidDensityKgM3: 6.5,
      gravityMps2: [0, 0, -19.6],
      temperatureK: 370,
      rainMmPerHour: 0,
      relativeHumidity: 0.1,
      windMps: [4, 1, 0],
      surfaceExcessK: 0,
      waterDepthM: 0,
      brokenGroundShare: 0,
      canopyShare: 0,
      daylight: true,
      imaginedLife: false,
      co2ColumnKgM2: 45000,
    };

    expect(checkDesignCauses(astrophage, quarryPlace).ok).toBe(false);
    expect(matchingParticleDesigns(quarryPlace).map(d => d.id)).not.toContain('Astrophage');

    const enabledPlace: ParticlePlaceCauses = { ...quarryPlace, imaginedLife: true };
    expect(checkDesignCauses(astrophage, enabledPlace).ok).toBe(true);
    expect(matchingParticleDesigns(enabledPlace).map(d => d.id)).toContain('Astrophage');

    const { body, optical } = astrophage.parts;
    expect(body.diameterRangeM).toEqual([ASTROPHAGE_PARTICLE.diameterM, ASTROPHAGE_PARTICLE.diameterM]);
    expect(body.particleDensityKgM3 * Math.PI / 6 * ASTROPHAGE_PARTICLE.diameterM ** 3).toBeCloseTo(ASTROPHAGE_PARTICLE.fullCellMassKg, 20);
    expect([optical.initialTemperatureK, optical.emissivePowerW]).toEqual([ASTROPHAGE_PARTICLE.shellTemperatureK, ASTROPHAGE_PARTICLE.shellThermalPowerW]);
    expect(astrophage.credit).toContain('owner');

    const still = { originM: [0, 0, 500] as [number, number, number], fluidDensityKgM3: 6.5, wind: { referenceWindMps: [0, 0, 0] as [number, number, number], gustAmplitudeMps: 0, roughnessLengthM: 0 } };
    const fallOf = (fullness: number): number => {
      const { emission, forces } = astrophage.parts, falling = makeSource('Astrophage', { ...still, parts: { ...astrophage.parts, emission: { ...emission, initialVelocityMps: [0, 0, 0], velocitySpreadMps: 0 }, body: { ...body, particleDensityKgM3: ASTROPHAGE_IN_CLOUDS.densityKgM3(fullness), terminalSpeedMps: ASTROPHAGE_IN_CLOUDS.fallsMps(fullness, 19.6), flutterAmplitudeM: 0 }, forces: { ...forces, gridSteps: 0 } } });
      const win = activeParticleWindow(falling, 20n * SECOND);
      if (!win.ok) throw new Error(win.error.kind);
      const state = inspectParticle(falling, win.value.endNumber - 40n, 20n * SECOND);
      if (!state.ok) throw new Error(state.error.kind);
      return -state.value.velocityMps[2];
    };
    expect(fallOf(0)).toBeGreaterThan(0);
    expect(fallOf(1)).toBeGreaterThan(20 * fallOf(0));
  });
});

describe('failures and the verb', () => {
  it('names each failure', () => {
    const rain = PARTICLE_DESIGNS.rain!.parts;
    const with_ = (parts: Partial<ParticleParts>) => validateParticleSource(makeSource('rain', { parts: { ...rain, ...parts } }));
    const many = Array.from({ length: 12 }, () => ({ source: makeSource('rain'), distanceToCameraM: 1 }));
    const answers: Result<unknown, ParticleFault>[] = [
      validateParticleSource(makeSource('rain', { peakRatePerS: -1 })),
      with_({ emission: { ...rain.emission, maxLifeS: 0 } }),
      validateParticleSource(makeSource('rain', { fluidDensityKgM3: -2 })),
      with_({ body: { ...rain.body, diameterRangeM: [0.05, 0.01] } }),
      with_({ forces: { ...rain.forces, gridSteps: MAX_PARTICLE_GRID_STEPS + 1 } }),
      activeParticleWindow(makeSource('rain'), 1n << 100n),
      blendParticleDesigns(PARTICLE_DESIGNS.bubbles!, PARTICLE_DESIGNS.sparks!, 0.5, 'bad-mix'),
      planParticleWork(many, steps(20), 1000, 2),
    ];
    const faults = answers.map(a => a.ok ? undefined : a.error);
    expect(faults.map(f => f?.kind)).toEqual(['invalid-rate', 'invalid-life', 'invalid-density', 'invalid-size', 'invalid-step-count', 'moment-out-of-range', 'blend-incompatible', 'too-many-sources']);
    for (const fault of faults) expect(describeParticleFault(fault!).length).toBeGreaterThan(8);
  });

  it('answers where flake 81,234 is and why, and says it stands on a bench', () => {
    const answer = particlesOf(['inspect', 'snow', '81234'], steps(13.5));
    expect(answer).toMatchObject({ stands: expect.stringContaining('not in the universe'), inspection: { number: 81234n, status: 'alive', why: expect.stringContaining('drag toward wind') } });
    expect(particlesOf(['levels', 'snow', '4000'], steps(13))).toMatchObject({ group: { stride: 4096 } });
    expect(particlesOf([], 0n)).toMatchObject({ designs: expect.arrayContaining(['Astrophage', 'rain']) });
    expect(() => particlesOf(['inspect', 'nothing'], 0n)).toThrow('Use one of rain');
  });
});
