import chipCode from '../../../../../src/engine/render/particles/chip.wgsl?raw';
import lawCode from '../../../../../src/engine/simulate/particles/law.wgsl?raw';
import thermalCode from '../../../../../src/engine/simulate/particles/thermal.wgsl?raw';
import { resolveWgslModule } from '../../../../../src/engine/render/gpu/wgsl-modules';
import { describe, it, expect } from 'vitest';
import { findParticleDesign, PARTICLE_DESIGNS } from '../../../../../src/makers/shared/particles/designs';
import { makeSource, good, LEVEL_SURFACE } from '../../simulate/particles/source';
import { living, total } from '../../simulate/particles/population';
import { steps } from '../../../../../src/universe/time/clock';
import { particleSum, groupFor, GROUP_OF, gatheringsAt } from '../../../../../src/engine/simulate/particles/levels';
import { SOURCE_CFG_FLOATS, SOURCE_HEADER_WORDS, packSourceConfigInto } from '../../../../../src/engine/simulate/particles/pack';
import { particleEvaluate } from '../../../../../src/engine/simulate/particles/law.twin';
import { activeParticleWindow } from '../../../../../src/makers/shared/particles/window';
import { planParticleWork, WORKGROUP_THREADS } from '../../../../../src/engine/simulate/particles/work';
import { ParticleFrameWriter } from '../../../../../src/engine/render/particles/frame';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { ParticlePlaceCauses, ParticleWindField } from '../../../../../src/makers/shared/particles/types';
import { type Around, cellsInReach, sourceFromDesignInCell } from '../../../../../src/makers/shared/particles/cells';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { packParticleBatch } from '../../../../../src/engine/render/particles/batch';
import { inspectParticle } from '../../../../../src/engine/simulate/particles/inspect';

const batchCode = resolveWgslModule('engine/render/particles/chip.wgsl', {
  'engine/render/particles/chip.wgsl': chipCode,
  'engine/simulate/particles/law.wgsl': lawCode,
  'engine/simulate/particles/thermal.wgsl': thermalCode,
});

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
  const place: ParticlePlaceCauses = { fluidDensityKgM3: 1.225, gravityMps2: [0, 0, -9.80665], temperatureK: 284,
    rainMmPerHour: 0.02, relativeHumidity: 0.92, windMps: [3.2, -1.5, 0], surfaceExcessK: 0, waterDepthM: 0, brokenGroundShare: 0.2, canopyShare: 0, daylight: true };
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
    const exec = new WgslExec(new WgslParser().parse(batchCode));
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
  });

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
