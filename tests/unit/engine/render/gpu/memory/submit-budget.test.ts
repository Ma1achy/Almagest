import { describe, expect, it } from 'vitest';
import { GpuClock, MARCH_MS_PER_PIXEL, submitBudgetMs, bandRows, carefulSubmits, marchGroups, marchPlan } from '../../../../../../src/engine/render/gpu/memory/march';

describe('submit budget', () => {
  it('fits marches per submit to the budget and bands a march that alone exceeds it', () => {
    expect(marchPlan(5)).toEqual({perSubmit: 24, bands: 1});
    expect(marchPlan(submitBudgetMs())).toEqual({perSubmit: 1, bands: 1});
    expect(marchPlan(submitBudgetMs() + 1)).toEqual({perSubmit: 1, bands: 2});
    // source: iPhone native march, half resolution 603 × 990 in three bands of about 81 ms
    const iphone = marchPlan(MARCH_MS_PER_PIXEL * 603 * 990);
    expect(iphone).toEqual({perSubmit: 1, bands: 3});
    expect(marchPlan(0)).toEqual({perSubmit: Infinity, bands: 1});
  });

  it('groups a frame of marches into submits, every march and band exactly once', () => {
    expect(marchGroups(0, 16, {perSubmit: 24, bands: 1})).toEqual([Array.from({length: 16}, (_, j) => [j, 0])]);
    expect(marchGroups(1, 5, {perSubmit: 2, bands: 1})).toEqual([[[1, 0], [2, 0]], [[3, 0], [4, 0]], [[5, 0]]]);
    expect(marchGroups(0, 2, {perSubmit: 1, bands: 3})).toEqual([[[0, 0]], [[0, 1]], [[0, 2]], [[1, 0]], [[1, 1]], [[1, 2]]]);
    for (const marchMs of [0.4, 7, 33, 119, 121, 243, 980]) {
      const plan = marchPlan(marchMs);
      for (const group of marchGroups(0, 16, plan)) {
        const ms = group.length * marchMs / plan.bands;
        expect(ms).toBeLessThanOrEqual(submitBudgetMs() + 1e-9);
      }
    }
  });

  it('cuts bands on even rows that cover the height without overlap', () => {
    for (const [h, bands] of [[990, 3], [431, 2], [64, 5], [7, 3], [320, 250], [1, 4]] as const) {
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
    await settle(20, 'frame');
    expect(clock.msPerPixel).toBe(0.01);
    await settle(50, 'march');
    expect(clock.msPerPixel).toBeCloseTo(0.05);
    await settle(5, 'march');
    expect(clock.msPerPixel).toBeCloseTo(0.05);
    await settle(5, 'frame');
    expect(clock.msPerPixel).toBeCloseTo(0.005);
    await settle(0, 'march');
    expect(clock.msPerPixel).toBeCloseTo(0.005);
    clock.marchTimed(30, pixels);
    expect(clock.msPerPixel).toBeCloseTo(0.03);
    for (let i = 0; i < 4; i++) await settle(10, 'march');
    expect(clock.msPerPixel).toBeCloseTo(0.01);
    expect(clock.probe).toBe(false);
    await settle(submitBudgetMs() + 10, 'frame');
    expect(clock.probe).toBe(true);
    await settle(10, 'march');
    expect(clock.probe).toBe(false);
  });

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
      // source: desktop sun march at native size, 220 ms
      const desktop = await overFrames(220, pixels, 40, {late});
      expect(Math.max(...desktop.slice(1).map(f => f.bands))).toBeLessThanOrEqual(3);
      expect(desktop.at(-1)!.bands).toBe(late ? 3 : 2);
      expect(desktop.at(-1)!.estimate).toBeGreaterThanOrEqual(220);
      expect(desktop.at(-1)!.estimate).toBeLessThan(1.3 * 220);
      const small = await overFrames(70, 756 * 473, 40, {late});
      expect(small.at(-1)!.bands).toBe(1);
      expect(Math.min(...small.map(f => f.estimate))).toBeGreaterThanOrEqual(70);
      // source: iPhone march, 243 ms
      const iphone = await overFrames(243, 603 * 990, 30, {late});
      expect(iphone.every(f => f.bands === 3)).toBe(true);
    }
    const perBand = await overFrames(220, pixels, 12, {perBand: false, late: true});
    expect(Math.max(...perBand.map(f => f.bands))).toBeGreaterThan(50);
  });

  it('measures again a march that rides in a frame over the budget', async () => {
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
    await submit('march', 220, pixels);
    expect(clock.probe).toBe(false);
    expect(marchPlan(clock.marchMs(pixels)).bands).toBe(2);
  });

  function display(ms: (passes: string[]) => number) {
    let t = 0; const clock = new GpuClock(() => t), sent: string[][] = [];
    const send = async (kind: 'rest' | 'frame', cost: number) => { let done!: () => void;
    clock.track(new Promise<void>(r => { done = r; }), kind, 0);
    t += cost;
    done();
    await null;
    await null; };
    return { clock, frame: async (view: string, passes: string[], counts = true) => {
      clock.expects(view, passes, counts); const all = ms(passes), split = clock.splitRest; sent.length = 0;
      if (split) { for (const p of passes.slice(0, -1)) { sent.push([p]);
      await send('rest', all / passes.length); }
      sent.push([passes.at(-1)!]);
      await send('frame', all / passes.length); }
      else { sent.push(passes); await send('frame', all); }
      return sent.length;
    } };
  }
  const GALAXY = ['cull', 'dust', 'look'], PLANET = ['cull', 'bodies: living', 'dust', 'look'];

  it('never puts a pass of unknown length into one submit with all others', async () => {
    const { clock, frame } = display(p => p.includes('bodies: living') ? 1900 : 10);
    for (let i = 0; i < 8; i++) expect(await frame('a', GALAXY)).toBe(3);
    expect(await frame('a', GALAXY)).toBe(1);
    for (let i = 0; i < 20; i++) expect(await frame('a', PLANET)).toBe(4);
    expect(clock.splitRest).toBe(true);
    expect(await frame('a', GALAXY)).toBe(1);
  });

  it('cuts anew for another scene or size, and joins again after eight calm frames', async () => {
    const { frame } = display(() => 10);
    for (const view of ['a', 'b', 'a']) { for (let i = 0; i < 8; i++) expect(await frame(view, PLANET)).toBe(4); expect(await frame(view, PLANET)).toBe(1); }
    for (let i = 0; i < 8; i++) { expect(await frame('a', [...PLANET, 'spawn'])).toBe(5); expect(await frame('a', PLANET)).toBe(1); }
    expect(await frame('a', [...PLANET, 'spawn'])).toBe(1); expect(await frame('a', GALAXY)).toBe(1);
  });

  it('learns nothing from frames whose passes are not timed, and cuts again after a long one', async () => {
    let ms = 10; const { clock, frame } = display(() => ms);
    for (let i = 0; i < 20; i++) expect(await frame('a', PLANET, false)).toBe(4);
    for (let i = 0; i < 8; i++) expect(await frame('a', PLANET)).toBe(4);
    expect(await frame('a', PLANET)).toBe(1); ms = 300; await frame('a', PLANET); ms = 10; expect(await frame('a', PLANET)).toBe(4);
    clock.expects('b', PLANET); for (let i = 0; i < 20; i++) { clock.apart(); clock.track(Promise.resolve(), 'frame', 0); await null; await null; }
    expect(await frame('b', PLANET)).toBe(4);
  });

  it('asks for a third of the time a submit after a loss', () => {
    expect(marchPlan(100).bands).toBe(1); carefulSubmits(true);
    try { expect(submitBudgetMs()).toBe(40); expect(marchPlan(100).bands).toBe(3); } finally { carefulSubmits(false); }
    expect(submitBudgetMs()).toBe(120);
  });

  it('learns a dearer page from a submit over the budget, and not from short ones', async () => {
    let t = 0;
    const c = new GpuClock(() => t),
      send = async (rays: number, ms: number) => { let done!: () => void;
      c.track(new Promise<void>(r => { done = r; }), 'page', c.pageMs(rays));
      t += ms;
      done();
      await null;
      await null; };
    c.msPerPixel = 1e-4; const before = c.pageMs(1e5); for (let i = 0; i < 9; i++) await send(1e3, 5); expect(c.pageMs(1e5)).toBe(before);
    await send(5e5, 300); expect(c.pageMs(5e5)).toBeCloseTo(300, 6); for (let i = 0; i < 60; i++) await send(5e5, 20); expect(c.pageRays).toBeLessThan(1.3);
  });

  it('sends the passes of a frame one by one until they are known to be short, and again when they are not', async () => {
    let t = 0;
    const c = new GpuClock(() => t),
      send = async (kind: 'rest' | 'frame', ms: number) => { let done!: () => void;
      c.track(new Promise<void>(r => { done = r; }), kind, 0);
      t += ms;
      done();
      await null;
      await null; };
    const frame = async (ms: number) => { if (c.splitRest) for (let i = 0; i < 9; i++) await send('rest', ms / 10); await send('frame', c.splitRest ? ms / 10 : ms); };
    expect(c.splitRest).toBe(true); for (let i = 0; i < 20; i++) await frame(100); expect(c.splitRest).toBe(true);
    for (let i = 0; i < 9; i++) await frame(20); expect(c.splitRest).toBe(false); await frame(300); expect(c.splitRest).toBe(true);
  });
});
