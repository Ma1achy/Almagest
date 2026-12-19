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
    // One lower exact sample (a completion that lost time to a late
    // delivery) cannot drop it: the estimate is the largest recent one.
    await settle(5, 'march');
    expect(clock.msPerPixel).toBeCloseTo(0.05);
    // A whole submit is an upper bound: a smaller one lowers it to the bound.
    await settle(5, 'frame');
    expect(clock.msPerPixel).toBeCloseTo(0.005);
    // Completions in the same task carry no duration and are ignored.
    await settle(0, 'march');
    expect(clock.msPerPixel).toBeCloseTo(0.005);
    clock.marchTimed(30, pixels);
    expect(clock.msPerPixel).toBeCloseTo(0.03);
    // Lower exact samples bring it down once the high one is old.
    for (let i = 0; i < 4; i++) await settle(10, 'march');
    expect(clock.msPerPixel).toBeCloseTo(0.01);
    // A mixed submit over the budget asks for the next march to be measured alone.
    expect(clock.probe).toBe(false);
    await settle(SUBMIT_BUDGET_MS + 10, 'frame');
    expect(clock.probe).toBe(true);
    await settle(10, 'march');
    expect(clock.probe).toBe(false);
  });

  // A display loop on a fake clock, as RenderResources and DustVolume.encode
  // submit it: a march that fits rides in the frame's submit; otherwise (or
  // when the clock asks to measure it) each band is a march submit of its
  // own, then the frame. The GPU runs them back to back; the page sees each
  // completion a delivery latency later, or (`late`) all of a frame's
  // together, as a busy page does: the first then takes all their time.
  async function overFrames(marchMs: number, pixels: number, frames: number, {perBand = true, late = false} = {}) {
    let t = 0;
    const clock = new GpuClock(() => t);
    const seen: {bands: number; estimate: number; longest: number}[] = [];
    const frameMs = 10;
    for (let f = 0; f < frames; f++) {
      const plan = marchPlan(clock.marchMs(pixels));
      const rows = pixels / 1000;
      const bands = Math.ceil(rows / bandRows(rows, plan.bands));
      const submits: {kind: 'march' | 'frame'; ms: number; pixels: number; band?: {first: boolean; last: boolean}}[] = [];
      if (bands > 1 || clock.probe) {
        for (let b = 0; b < bands; b++) {
          submits.push({kind: 'march', ms: marchMs / bands, pixels: pixels / bands,
            band: bands > 1 && perBand ? {first: b === 0, last: b === bands - 1} : undefined});
        }
        submits.push({kind: 'frame', ms: frameMs, pixels: 0});
      } else submits.push({kind: 'frame', ms: marchMs + frameMs, pixels});
      seen.push({bands, estimate: clock.marchMs(pixels), longest: Math.max(...submits.map(s => s.ms))});
      let gpu = t;
      const deliveries: {at: number; resolve: () => void}[] = [];
      for (const s of submits) {
        let resolve!: () => void;
        const done = new Promise<void>(r => { resolve = r; });
        clock.track(done, s.kind, s.ms, s.pixels, s.band);
        gpu += s.ms;
        deliveries.push({at: gpu + 15, resolve});
      }
      if (late) for (const d of deliveries) d.at = gpu + 15;
      for (const d of deliveries) {
        t = Math.max(t, d.at);
        d.resolve();
        await Promise.resolve();
        await Promise.resolve();
      }
      t += 5;
    }
    return seen;
  }

  it('times a banded march whole, so its band count does not feed its own estimate', async () => {
    const pixels = 1512 * 945;
    for (const late of [false, true]) {
      // The desktop sun march at native size: 220 ms, in two or three bands
      // (a late delivery also counts the frame's own submit after it).
      const desktop = await overFrames(220, pixels, 40, {late});
      expect(Math.max(...desktop.slice(1).map(f => f.bands))).toBeLessThanOrEqual(3);
      expect(desktop.at(-1)!.bands).toBe(late ? 3 : 2);
      expect(desktop.at(-1)!.estimate).toBeGreaterThanOrEqual(220);
      expect(desktop.at(-1)!.estimate).toBeLessThan(1.3 * 220);
      // A march that fits rides in the frame and is never estimated under its cost.
      const small = await overFrames(70, 756 * 473, 40, {late});
      expect(small.at(-1)!.bands).toBe(1);
      expect(Math.min(...small.map(f => f.estimate))).toBeGreaterThanOrEqual(70);
      // The iPhone march (243 ms, the prior) holds three bands throughout.
      const iphone = await overFrames(243, 603 * 990, 30, {late});
      expect(iphone.every(f => f.bands === 3)).toBe(true);
    }
    // Measured band by band, the first band of a late delivery takes the
    // whole march over its own pixels, and the estimate runs away.
    const perBand = await overFrames(220, pixels, 12, {perBand: false, late: true});
    expect(Math.max(...perBand.map(f => f.bands))).toBeGreaterThan(50);
  });

  it('measures again a march that rides in a frame over the budget', async () => {
    // The estimate fell under the cost (a short interval, a lighter view
    // before): the march rides in the frame, which then runs long.
    let t = 0;
    const clock = new GpuClock(() => t);
    const pixels = 1000;
    const submit = async (kind: 'march' | 'frame', ms: number, px: number) => {
      let resolve!: () => void;
      const done = new Promise<void>(r => { resolve = r; });
      clock.track(done, kind, ms, px);
      t += ms;
      resolve();
      await done;
      await Promise.resolve();
    };
    clock.marchTimed(50, pixels);
    expect(marchPlan(clock.marchMs(pixels)).bands).toBe(1);
    await submit('frame', 230, pixels);
    expect(clock.probe).toBe(true);
    // DustVolume.encode now puts the march in a submit of its own.
    await submit('march', 220, pixels);
    expect(clock.probe).toBe(false);
    expect(marchPlan(clock.marchMs(pixels)).bands).toBe(2);
  });
});
