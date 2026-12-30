import { describe, expect, it } from 'vitest';
import {
  CHEAP_FIELD_MS,
  chooseFieldStrategy,
  FIELD_LEVEL_TABLE,
  LeveledField,
  refineWithMean,
  shouldPrepareWholeGlobe,
  wholeFieldLevels,
  WORLD_GLOBE_START_PX,
} from '../../../../../src/engine/run/level/field-levels';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';

describe('field level cost policy and mean-preserving refinement', () => {
  it('chooses whole-means for cheap fields and coarse-law-refine for dear fields across web, galaxy, system and planet', () => {
    expect(chooseFieldStrategy(2.15)).toBe('whole-means');
    expect(chooseFieldStrategy(CHEAP_FIELD_MS)).toBe('whole-means');
    expect(chooseFieldStrategy(100)).toBe('coarse-law-refine');

    const domains = new Set(FIELD_LEVEL_TABLE.map(row => row.domain));
    expect([...domains].sort()).toEqual(['galaxy', 'planet', 'system', 'web']);
    const planetFields = new Set(FIELD_LEVEL_TABLE.filter(r => r.domain === 'planet').map(r => r.field));
    for (const required of ['crust', 'heights', 'climate', 'water', 'life']) {
      expect(planetFields.has(required), required).toBe(true);
    }
    for (const row of FIELD_LEVEL_TABLE) {
      expect(row.strategy).toBe(chooseFieldStrategy(row.fullCostMs));
      expect(row.fullCostMs).toBeGreaterThan(0);
    }
    expect(shouldPrepareWholeGlobe(WORLD_GLOBE_START_PX - 0.5, false)).toBe(false);
    expect(shouldPrepareWholeGlobe(WORLD_GLOBE_START_PX, false)).toBe(true);
    expect(shouldPrepareWholeGlobe(WORLD_GLOBE_START_PX + 5, true)).toBe(false);
  });

  it('builds cheap fields whole with coarse levels equal to exact fine means', () => {
    const w = 16, h = 16, c = 2;
    const data = new Float32Array(w * h * c);
    for (let i = 0; i < w * h; i++) {
      data[2 * i] = 280 + 20 * Math.sin(i * 0.3);
      data[2 * i + 1] = 0.4 + 0.3 * Math.cos(i * 0.5);
    }
    const pyramid = wholeFieldLevels(w, h, c, data);
    let sum0 = 0, sum1 = 0;
    for (let i = 0; i < w * h; i++) {
      sum0 += data[2 * i]!;
      sum1 += data[2 * i + 1]!;
    }
    expect(pyramid.globalMean[0]).toBeCloseTo(sum0 / (w * h), 4);
    expect(pyramid.globalMean[1]).toBeCloseTo(sum1 / (w * h), 4);

    const field = new LeveledField({
      id: 'cheap-test',
      channels: c,
      fullCostMs: 5,
      coarseWidth: 4,
      coarseHeight: 4,
      fineWidth: w,
      fineHeight: h,
      evaluateCoarse: () => { throw Error('cheap field should be built whole'); },
      evaluateFine: () => data,
    }, 'world-1');
    expect(field.strategy).toBe('whole-means');
    expect(field.readyFine).toBe(true);
    expect(field.levelFor(false).width).toBe(4);
    expect(field.levelFor(true).width).toBe(16);
    expect(field.globalMean()[0]).toBeCloseTo(pyramid.globalMean[0]!, 4);
  });

  it('evaluates dear fields coarse immediately and refines in background while holding the exact coarse mean', async () => {
    const coarse = Float32Array.of(10, 20, 30, 40);
    const fineRaw = new Float32Array(16);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const cx = x >> 1, cy = y >> 1;
        fineRaw[y * 4 + x] = coarse[cy * 2 + cx]! + 1.5 + ((x & 1) ? 2 : -2);
      }
    }
    const checked = refineWithMean(coarse, fineRaw, 2, 2, 4, 4, 1);
    expect(checked.maxDriftBefore).toBeCloseTo(1.5, 5);
    expect(checked.maxDriftAfter).toBeLessThan(1e-5);

    let runs = 0;
    const jobs = new Jobs({
      size: 1,
      stop() {},
      run: async () => {
        runs++;
        return { data: fineRaw };
      },
    });
    try {
      const field = new LeveledField({
        id: 'dear-climate',
        channels: 1,
        fullCostMs: 300,
        coarseWidth: 2,
        coarseHeight: 2,
        fineWidth: 4,
        fineHeight: 4,
        evaluateCoarse: () => coarse,
        evaluateFine: () => fineRaw,
      }, 'planet-A1');
      expect(field.strategy).toBe('coarse-law-refine');
      expect(field.readyFine).toBe(false);
      expect(field.levelFor(true).width).toBe(2);
      const meanBefore = field.globalMean()[0]!;
      const refined = await field.prepareFine(jobs, 'going');
      expect(runs).toBe(1);
      expect(refined.ok).toBe(true);
      expect(field.readyFine).toBe(true);
      if (!refined.ok) return;
      expect(refined.value.width).toBe(4);
      let meanAfter = 0;
      for (let i = 0; i < refined.value.data.length; i++) meanAfter += refined.value.data[i]!;
      meanAfter /= refined.value.data.length;
      expect(meanAfter).toBeCloseTo(meanBefore, 5);
    } finally {
      jobs.stop();
    }
  });

  it('returns a named Result fault and keeps the coarse level standing when refinement fails', async () => {
    const coarse = Float32Array.of(12, 18, 24, 30);
    const jobs = new Jobs({
      size: 1,
      stop() {},
      run: () => Promise.reject(new Error('worker stopped')),
    });
    try {
      const field = new LeveledField({
        id: 'failing-water',
        channels: 1,
        fullCostMs: 1100,
        coarseWidth: 2,
        coarseHeight: 2,
        fineWidth: 4,
        fineHeight: 4,
        evaluateCoarse: () => coarse,
        evaluateFine: () => new Float32Array(16),
      }, 'planet-B2');
      const res = await field.prepareFine(jobs, 'going');
      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.error.kind).toBe('field-refine-failed');
      expect(field.readyFine).toBe(false);
      expect(field.levelFor(true).width).toBe(2);
    } finally {
      jobs.stop();
    }
  });
});
