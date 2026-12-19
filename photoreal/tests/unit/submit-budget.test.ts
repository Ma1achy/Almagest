import { describe, expect, it } from 'vitest';
import { GpuClock, MARCH_MS_PER_PIXEL, SUBMIT_BUDGET_MS, bandRows, marchGroups, marchPlan } from '../../src/photometric/gpu/submit-budget';

describe('submit budget', () => {
  it('fits marches per submit to the budget and bands a march that alone exceeds it', () => {
    expect(marchPlan(5)).toEqual({perSubmit: 24, bands: 1});
    expect(marchPlan(SUBMIT_BUDGET_MS)).toEqual({perSubmit: 1, bands: 1});
    expect(marchPlan(SUBMIT_BUDGET_MS + 1)).toEqual({perSubmit: 1, bands: 2});
    // The iPhone native march (603 x 990 half resolution): three bands of ~81 ms.
    const iphone = marchPlan(MARCH_MS_PER_PIXEL * 603 * 990);
    expect(iphone).toEqual({perSubmit: 1, bands: 3});
    expect(marchPlan(0)).toEqual({perSubmit: Infinity, bands: 1});
  });

  it('groups a frame of marches into submits, every march and band exactly once', () => {
    expect(marchGroups(0, 16, {perSubmit: 24, bands: 1})).toEqual([Array.from({length: 16}, (_, j) => [j, 0])]);
    expect(marchGroups(1, 5, {perSubmit: 2, bands: 1})).toEqual([[[1, 0], [2, 0]], [[3, 0], [4, 0]], [[5, 0]]]);
    expect(marchGroups(0, 2, {perSubmit: 1, bands: 3})).toEqual([[[0, 0]], [[0, 1]], [[0, 2]], [[1, 0]], [[1, 1]], [[1, 2]]]);
    // Each submit's estimated work stays within the budget.
    for (const marchMs of [0.4, 7, 33, 119, 121, 243, 980]) {
      const plan = marchPlan(marchMs);
      for (const group of marchGroups(0, 16, plan)) {
        const ms = group.length * marchMs / plan.bands;
        expect(ms).toBeLessThanOrEqual(SUBMIT_BUDGET_MS + 1e-9);
      }
    }
  });

  it('cuts bands on even rows that cover the height without overlap', () => {
    for (const [h, bands] of [[990, 3], [431, 2], [64, 5], [7, 3], [320, 250], [1, 4]] as const) {
      // DustVolume.encode keeps the bands that hold rows, then cuts them again.
      const kept = Math.ceil(h / bandRows(h, bands));
      const rows = bandRows(h, kept);
      expect(kept).toBeLessThanOrEqual(bands);
      expect(rows % 2).toBe(0);
      expect(rows * kept).toBeGreaterThanOrEqual(h);
      expect(rows * (kept - 1)).toBeLessThan(h);
    }
  });

  it('measures march cost from completions: exact samples rise at once, bounds only lower it', async () => {
    let t = 0;
    const clock = new GpuClock(() => t);
    const pixels = 1000;
    const settle = async (ms: number, kind: 'march' | 'frame') => {
      let resolve!: () => void;
      const done = new Promise<void>(r => { resolve = r; });
      clock.track(done, kind, 10, pixels);
      expect(clock.inFlightMs).toBe(10);
      t += ms;
      resolve();
      await done;
      await Promise.resolve();
      expect(clock.inFlightMs).toBe(0);
    };
    clock.msPerPixel = 0.01;
    // A whole frame of 20 ms bounds the march at 0.02 ms/px: no change upward.
    await settle(20, 'frame');
    expect(clock.msPerPixel).toBe(0.01);
    // A march-only submit of 50 ms is exact: the estimate rises at once.
    await settle(50, 'march');
    expect(clock.msPerPixel).toBeCloseTo(0.05);
    // Lower samples halve the gap at most.
    await settle(5, 'march');
    expect(clock.msPerPixel).toBeCloseTo(0.025);
    await settle(5, 'frame');
    expect(clock.msPerPixel).toBeCloseTo(0.0125);
    // Completions in the same task carry no duration and are ignored.
    await settle(0, 'march');
    expect(clock.msPerPixel).toBeCloseTo(0.0125);
    clock.marchTimed(30, pixels);
    expect(clock.msPerPixel).toBeCloseTo(0.03);
  });
});
