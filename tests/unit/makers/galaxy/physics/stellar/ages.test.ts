import { expect, it } from 'vitest';
import { generateProceduralSplats, PRESETS } from '../../../../../../src/makers/galaxy/presets/procedural/index';
import { AGE_ROWS, AGE_ROW_STEP, middleDepth, reduction, lightByAge, shapeOf, sigmaU } from '../../../../../../src/makers/galaxy/physics/stellar/ages';
import { historyOf, MIDDLE, YOUNG_LIFE, youngParts } from '../../../../../../src/makers/galaxy/physics/galaxy-model';
import { stellarLight } from '../../../../../../src/makers/galaxy/scene/stellar/populations';

it('answers a density wave less the faster the stars move', () => {
  // (1 - e^-x I0(x)) / x, I0(1) = 1.2660659, I0(5) = 27.2398718.
  expect(reduction(1)).toBeCloseTo(1 - Math.exp(-1) * 1.2660659, 6);
  expect(reduction(5)).toBeCloseTo((1 - Math.exp(-5) * 27.2398718) / 5, 6);
  expect(sigmaU(10)).toBeCloseTo(41.899, 3);
  const mw = middleDepth(.11, 4, Math.tan(12 * Math.PI / 180), 1.4);
  expect(mw).toBeGreaterThan(.2);
  expect(mw).toBeLessThan(.4);
  expect(middleDepth(0, 2, .3, 1.4)).toBe(0);
});

it('shares out the light of each age once', () => {
  for (const id of ['spiral', 'barred', 'flocculent'] as const) {
    const p = PRESETS[id];
    const ctx = generateProceduralSplats(p).structureCtx, table = lightByAge(ctx);
    for (const c of [0, 1, 2, 3]) {
      const s = shapeOf(table, c);
      let light = 0;
      for (let i = 0; i < AGE_ROWS; i++) light += 2 * Math.PI * (i + .5) * AGE_ROW_STEP ** 2 * s[i]! * Math.exp(-(i + .5) * AGE_ROW_STEP / .55);
      expect(light).toBeCloseTo(1, 6);
    }
    // The two younger parts and the middle one stand as their births and light per star formed.
    const l = stellarLight(ctx.params, ctx), young = youngParts(historyOf(p).births).reduce((t, y) => t + y.light, 0);
    expect((l.field + l.resolved) / (l.ob + l.hii + l.dispersed)).toBeCloseTo(historyOf(p).births[2] * MIDDLE.light / young, 1);
    expect(YOUNG_LIFE).toBe(100);
  }
});
