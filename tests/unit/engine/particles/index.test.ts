import { ASTROPHAGE_IN_CLOUDS } from '../../../../src/makers/star-life/growth/in-clouds';
import { ASTROPHAGE_PARTICLE } from '../../../../src/makers/star-life/flight/particles';
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import type { Fault, Result } from '../../../../src/core/result';
import { SECOND, YEAR_S, filmMoment, steps, type Moment } from '../../../../src/universe/time/clock';
import { FlatScene } from '../../../../src/engine/debug-picture/scene';
import { packParticleBatch } from '../../../../src/engine/particles/batch';
import chipCode from '../../../../src/engine/particles/chip.wgsl?raw';
import lawCode from '../../../../src/engine/particles/law.wgsl?raw';
import { ParticleFrameWriter } from '../../../../src/engine/particles/frame';
import { inspectParticle, type ParticleInspection } from '../../../../src/engine/particles/inspect';
import { GROUP_OF, gatheringsAt, groupFor, particleSum } from '../../../../src/engine/particles/levels';
import { WORKGROUP_THREADS, planParticleWork } from '../../../../src/engine/particles/work';
import { particleEvaluate } from '../../../../src/engine/particles/law.twin';
import { SOURCE_CFG_FLOATS, SOURCE_HEADER_WORDS, packSourceConfigInto } from '../../../../src/engine/particles/pack';
import { blendParticleDesigns, checkDesignCauses, lendParticlePart, matchingParticleDesigns, varyParticleDesign } from '../../../../src/makers/particles/bases';
import { cellsInReach, sourceFromDesignInCell, type Around } from '../../../../src/makers/particles/cells';
import { PARTICLE_DESIGNS, findParticleDesign } from '../../../../src/makers/particles/designs';
import { describeParticleFault, type ParticleFault } from '../../../../src/makers/particles/faults';
import { resuspendedSourceOf, settledMatterAt, splashSourceOf } from '../../../../src/makers/particles/settled';
import type { ParticleParts, ParticlePlaceCauses, ParticleSourceRecord, ParticleSurfacePatch, ParticleWindField } from '../../../../src/makers/particles/types';
import { MAX_PARTICLE_GRID_STEPS, validateParticleDesign, validateParticleSource } from '../../../../src/makers/particles/validate';
import { activeParticleWindow } from '../../../../src/makers/particles/window';
import { particlesOf } from '../../../../src/ui/inspect/particles';

function good<T, E extends Fault>(result: Result<T, E>): T {
  if (!result.ok) throw new Error(result.error.kind);
  return result.value;
}

const CALM_WIND: ParticleWindField = {
  referenceWindMps: [2.4, -1.1, 0],
  gustAmplitudeMps: 0.75,
  roughnessLengthM: 0.02,
};

const LEVEL_SURFACE: ParticleSurfacePatch = {
  groundHeightAtOriginM: 0,
  groundSlopeX: 0,
  groundSlopeY: 0,
  waterLevelM: null,
};

function makeSource(
  designId: string,
  overrides: Partial<ParticleSourceRecord> = {},
): ParticleSourceRecord {
  const design = findParticleDesign(designId)!;
  return {
    address: `universe:1/body:earth/pcell:4,10,12,0/${design.id}`,
    seed: 918273,
    designId: design.id,
    epoch: 0n,
    durationS: null,
    peakRatePerS: design.parts.emission.baseRatePerS,
    activeRateShare: 1,
    originM: [0, 0, design.parts.termination.underwater ? -design.parts.emission.halfExtentM[2] - 2 : design.parts.emission.halfExtentM[2] + 2],
    fluidDensityKgM3: design.parts.body.defaultFluidDensityKgM3,
    gravityMps2: design.parts.forces.defaultGravityMps2,
    parts: design.parts,
    wind: CALM_WIND,
    surface: design.parts.termination.underwater
      ? { ...LEVEL_SURFACE, groundHeightAtOriginM: -15, waterLevelM: 0 }
      : LEVEL_SURFACE,
    ...overrides,
  };
}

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

function living(source: ParticleSourceRecord, now: Moment): ParticleInspection[] {
  const { firstNumber, endNumber } = good(activeParticleWindow(source, now));
  const found: ParticleInspection[] = [];
  for (let n = firstNumber; n < endNumber; n++) {
    const one = good(inspectParticle(source, n, now));
    if (one.status === 'alive') found.push(one);
  }
  return found;
}

const total = (all: readonly ParticleInspection[], of: 'massKg' | 'coverM2' | 'emissivePowerW') => all.reduce((sum, p) => sum + p[of], 0);

describe('levels of particles', () => {
  it('sums to the mass, cover and light of the living ones, whatever ends, cools or flashes them', () => {
    for (const id of ['snow', 'rain', 'sparks', 'embers', 'fireflies', 'bubbles', 'ejecta']) {
      const peakRatePerS = 2000 / findParticleDesign(id)!.parts.emission.maxLifeS, inWater = { referenceWindMps: [0.08, 0.02, 0], gustAmplitudeMps: 0.015, roughnessLengthM: 0 } as const;
      const source = makeSource(id, { peakRatePerS, ...id === 'bubbles' && { wind: inWater } });
      const seen = [0, 1, 2, 3].flatMap(k => living(source, steps(500 + 37.3 * k)));
      const sum = particleSum(source);
      expect(seen.length / 4 / sum.living, id).toBeCloseTo(1, 0.8);
      expect(total(seen, 'massKg') / 4 / sum.massKg, id).toBeCloseTo(1, 0.6);
      expect(total(seen, 'coverM2') / 4 / sum.coverM2, id).toBeCloseTo(1, 0.6);
      if (sum.emissivePowerW > 0) expect(total(seen, 'emissivePowerW') / 4 / sum.emissivePowerW, id).toBeCloseTo(1, 0.6);
    }
  });

  it('gathers sixteen into one without gain, loss or leap', () => {
    const source = makeSource('snow', { parts: { ...PARTICLE_DESIGNS.snow!.parts, body: { ...PARTICLE_DESIGNS.snow!.parts.body, diameterRangeM: [0.003, 0.003] } } });
    const coverOf = (number: number, gatherings: number) => {
      const group = groupFor(gatherings);
      if (number % group.stride) return 0;
      const cfg = new Array<number>(SOURCE_CFG_FLOATS).fill(0), words = new Array<number>(SOURCE_HEADER_WORDS).fill(0);
      packSourceConfigInto(source, cfg, 0, words, 0, group);
      const across = particleEvaluate(cfg, words, number, 0, 0.01, 0, 1, 1, 0)[9]!;
      return across * across;
    };
    const block = Array.from({ length: GROUP_OF * GROUP_OF }, (_, i) => i);
    for (const gatherings of [0, 0.3, 0.999, 1, 1.5, 2]) {
      const cover = block.reduce((sum, n) => sum + coverOf(n, gatherings), 0);
      expect(cover / (block.length * 0.003 * 0.003), String(gatherings)).toBeCloseTo(1, 4);
    }
    for (const n of [1, 16, 256]) for (const edge of [1, 2])
      expect(Math.abs(coverOf(n, edge - 1e-6) - coverOf(n, edge + 1e-6)), `${n} at ${edge}`).toBeLessThan(1e-7);
  });

  it('keeps the same ones as the clock goes on, so that a far cloud does not flicker', () => {
    const source = makeSource('snow');
    for (const now of [steps(100), steps(100.4), steps(101.7)]) {
      const window = good(activeParticleWindow(source, now, 256)), all = good(activeParticleWindow(source, now));
      expect(window.firstNumber % 256n).toBe(0n);
      expect(window.firstNumber - all.firstNumber).toBeLessThan(256n);
      expect(BigInt(window.candidateCount)).toBe((window.endNumber - window.firstNumber + 255n) / 256n);
    }
    expect(gatheringsAt(source, 1, 900)).toBe(0);
    expect(gatheringsAt(source, 4000, 900)).toBeGreaterThan(gatheringsAt(source, 400, 900));
  });

  it('holds a hundred thousand to its bound of work by gathering, and leaves nobody out', () => {
    const asks = Array.from({ length: 16 }, (_, i) => ({ source: makeSource('rain', { seed: 1000 + i, peakRatePerS: 4000 }), distanceToCameraM: 1.2 + i }));
    const work = good(planParticleWork(asks, steps(30), 1200, 100_000));
    expect(work.plans).toHaveLength(16);
    expect(work.evaluatedSlots).toBeLessThanOrEqual(100_000);
    expect(work.coarserByGatherings).toBeGreaterThan(0);
    expect(work.mostSolverSteps).toBe(work.evaluatedSlots * 7);
    const drawn = good(new ParticleFrameWriter().drawIntoScene(new FlatScene(), 0, asks.slice(0, 1), steps(30), 1200, 3000));
    expect(drawn.solverStepsRun).toBeLessThanOrEqual(drawn.work.mostSolverSteps);
    expect(drawn.marksDrawn).toBeGreaterThan(20);
  });
});

describe('sheets of rain over a land', () => {
  const place: ParticlePlaceCauses = { fluidDensityKgM3: 1.225, gravityMps2: [0, 0, -9.80665], temperatureK: 284, rainMmPerHour: 0.02, relativeHumidity: 0.92, windMps: [3.2, -1.5, 0], surfaceExcessK: 0, waterDepthM: 0, brokenGroundShare: 0.2, canopyShare: 0, daylight: true };
  const calm: ParticleWindField = { referenceWindMps: [0, 0, 0], gustAmplitudeMps: 0, roughnessLengthM: 0 };
  const rain = PARTICLE_DESIGNS.rain!, now = steps(95);
  const around = (eyeM: Around['eyeM']): Around => ({ parentAddress: 'body:earth/face:2', parentSeed: 12345, eyeM, reachM: 12, cellWidthM: 16, cellHeightM: 12, level: 8 });
  const dropsNear = (eyeM: Around['eyeM'], middleM: readonly [number, number, number], withinM: number) =>
    cellsInReach(around(eyeM), rain, 0)
      .map(cell => sourceFromDesignInCell(cell, rain, place, calm, LEVEL_SURFACE)).filter(s => s !== undefined)
      .flatMap(source => living(source, now))
      .filter(({ positionM: p }) => Math.hypot(p[0] - middleM[0], p[1] - middleM[1], p[2] - middleM[2]) < withinM);

  it('shows the same drops at the same places to eyes at different places and heights', () => {
    const middleM = [8, 8, 14] as const;
    const low = dropsNear([6, 9, 8], middleM, 5).map(p => [p.particleAddress, ...p.positionM].join()).sort();
    const high = dropsNear([10, 5, 19], middleM, 5).map(p => [p.particleAddress, ...p.positionM].join()).sort();
    expect(low.length).toBeGreaterThan(5);
    expect(high).toEqual(low);
  });

  it('holds as much water in the air as the rain that is asked for', () => {
    const drops = dropsNear([8, 8, 14], [8, 8, 14], 11), massKg = total(drops, 'massKg');
    const wantedKg = (place.rainMmPerHour / 3600 / rain.parts.body.terminalSpeedMps) * (4 / 3) * Math.PI * 11 ** 3;
    expect(drops.length).toBeGreaterThan(40);
    expect(massKg / wantedKg).toBeGreaterThan(0.6);
    expect(massKg / wantedKg).toBeLessThan(1.5);
  });

  it('puts what the ground gives off only into the cell that holds the ground', () => {
    const cell = { ...around([0, 0, 1]), cellX: 0, cellY: 0, cellZ: 0 }, pollen = PARTICLE_DESIGNS.pollen!;
    expect(sourceFromDesignInCell(cell, pollen, place, calm, LEVEL_SURFACE)).toBeDefined();
    expect(sourceFromDesignInCell({ ...cell, cellZ: 1 }, pollen, place, calm, LEVEL_SURFACE)).toBeUndefined();
  });
});

describe('one law on chip and processor', () => {
  it('runs the real shader for every kind of path, singles and groups, and agrees with the twin', () => {
    const exec = new WgslExec(new WgslParser().parse(chipCode.replace('// #import ./law.wgsl', () => lawCode)));
    const now = steps(81_234 / 4 + 3.25);
    const asks = [['snow', 1.5], ['ejecta', 1.5], ['sparks', 0.05], ['comet-dust', 0.001], ['ring-grains', 4], ['bubbles', 0.5], ['snow', 60]] as const;
    for (const [id, distanceToCameraM] of asks) {
      const source = makeSource(id, { peakRatePerS: id === 'snow' ? 4 : 150 / findParticleDesign(id)!.parts.emission.maxLifeS, seed: 77 });
      const batch = good(packParticleBatch([{ source, distanceToCameraM }], now, 1000));
      const { group, window, evaluatedSlots } = batch.work.plans[0]!;
      const marks = new Uint32Array(evaluatedSlots * 12), lines = new Uint32Array(evaluatedSlots * 16), about = new Uint32Array(evaluatedSlots * 4);
      exec.dispatchWorkgroups('particle_batch_main', [Math.ceil(evaluatedSlots / WORKGROUP_THREADS), 1, 1], {
        0: { 0: batch.header, 1: batch.sourcesCfg, 2: batch.sourcesWords, 3: batch.sourcesTiming, 4: batch.sourceSpans, 5: marks, 6: lines, 7: about },
      });
      const at = new Float32Array(marks.buffer), tail = new Float32Array(lines.buffer);
      let alive = 0;
      for (let slot = 0; slot < evaluatedSlots; slot++) {
        const one = good(inspectParticle(source, window.firstNumber + BigInt(slot * group.stride), now)), where = `${id} ${one.number}`;
        expect(about[slot * 4] === 1, where).toBe(one.status === 'alive');
        if (one.status !== 'alive') continue;
        alive++;
        const near = 1e-5 * Math.max(1, ...one.positionM.map(Math.abs)) + 1e-4;
        for (let a = 0; a < 3; a++) {
          expect(Math.abs(at[slot * 12 + a]! - one.positionM[a]!), where).toBeLessThan(near);
          expect(Math.abs(tail[slot * 16 + 8 + a]! - one.wayTailM[a]!), where).toBeLessThan(near);
        }
      }
      expect(alive, id).toBeGreaterThan(0);
    }
  }, 120_000);

  it('ends a thrown one where it met the ground, whenever one asks', () => {
    const source = makeSource('ejecta', { peakRatePerS: 20 }), window = good(activeParticleWindow(source, steps(100)));
    let met = 0;
    for (let n = window.firstNumber; n < window.endNumber; n++) {
      const now = good(inspectParticle(source, n, steps(100)));
      if (now.status !== 'ended-by-ground') continue;
      const later = good(inspectParticle(source, n, steps(100.25)));
      if (later.status !== 'ended-by-ground') continue;
      met++;
      for (let a = 0; a < 3; a++) expect(later.positionM[a]).toBeCloseTo(now.positionM[a]!, 3);
      expect(later.lifetimeS).toBeCloseTo(now.lifetimeS, 4);
      expect(now.lifetimeS).toBeLessThan(now.ageS);
    }
    expect(met).toBeGreaterThan(5);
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
