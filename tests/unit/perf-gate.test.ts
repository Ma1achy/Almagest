import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PASS_FAMILY,
  SUBPASS_TO_PASS,
  cameraPath,
  combineRepeats,
  gate,
  percentile,
  summariseRun,
  type Budgets,
  type FrameSample,
  type Results,
  type RunSummary,
} from '../../tools/perf/gate.mjs';

const budgets = JSON.parse(
  readFileSync(new URL('../../tools/perf/budgets.json', import.meta.url), 'utf8'),
) as Budgets;
const frameGraph = readFileSync(new URL('../../src/photometric/gpu/frame-graph.ts', import.meta.url), 'utf8');

function frame(i: number, cpuMs: number, gpuSpanMs: number | null, rendered = true): FrameSample {
  return {
    rafMs: i * 16.7,
    rendered,
    cpuMs,
    cpuStages: { totalMs: cpuMs },
    gpu: gpuSpanMs === null ? null : { gpuSpanMs, subpasses: { rasterTilesMs: gpuSpanMs / 2, newPassMs: 1 } },
  };
}

function results(cost: number): Results {
  const s = (): RunSummary => ({ projectedP95Ms: cost }) as RunSummary;
  return { scenarios: { orbit: { desktop: s(), mobile_lowcontent: s() } } };
}

describe('perf budgets config', () => {
  it('covers the P1 scenarios on desktop and the mobile low tier', () => {
    expect(Object.keys(budgets.scenarios).sort()).toEqual(
      ['deep_field', 'deep_zoom', 'fly', 'merger', 'orbit', 'survey'].sort(),
    );
    expect(budgets.tiers.desktop!.budgetMs).toBeCloseTo(16.7);
    expect(budgets.tiers.mobile!.budgetMs).toBeCloseTo(33.3);
    expect(budgets.tiers.mobile!.informational).toBeFalsy();
    expect(budgets.tiers.mobile_lowcontent!.informational).toBe(true);
  });

  it('builds every scenario path at the configured length', () => {
    for (const [id, sc] of Object.entries(budgets.scenarios)) {
      const keyframes =
        sc.path.kind === 'keyframes'
          ? (JSON.parse(readFileSync(new URL(`../../tools/perf/${sc.path.file}`, import.meta.url), 'utf8')) as {
              frames: Record<string, unknown>[];
            }).frames
          : null;
      const cams = cameraPath(sc.path, budgets.run.measureFrames, keyframes);
      expect(cams, id).toHaveLength(budgets.run.measureFrames);
      // Each frame must move the camera, or the session would not render it.
      for (let i = 1; i < cams.length; i++) {
        expect(JSON.stringify(cams[i]), `${id} frame ${i}`).not.toBe(JSON.stringify(cams[i - 1]));
      }
    }
  });

  it('names only passes the J2 pass graph declares', () => {
    for (const pass of Object.values(SUBPASS_TO_PASS)) {
      expect(frameGraph, pass).toContain(`name: '${pass}'`);
      expect(PASS_FAMILY[pass], pass).toBeDefined();
    }
  });
});

describe('camera paths', () => {
  it('ping-pongs keyframes without a jump', () => {
    const keys = [{ k: 0 }, { k: 1 }, { k: 2 }];
    expect(cameraPath({ kind: 'keyframes' }, 7, keys).map((c) => c.k)).toEqual([0, 1, 2, 1, 0, 1, 2]);
  });

  it('zooms out and back to the start', () => {
    const cams = cameraPath({ kind: 'zoom', base: {}, zoomFrom: 2, zoomTo: 32 }, 9);
    expect(cams[0]!.zoom).toBeCloseTo(2);
    expect(cams[4]!.zoom).toBeCloseTo(32);
    expect(cams[8]!.zoom).toBeCloseTo(2);
  });
});

describe('run summary', () => {
  it('takes the larger of CPU and GPU p95, and scales the projection', () => {
    const frames = Array.from({ length: 101 }, (_, i) => frame(i, i / 10, i % 2 === 0 ? 2 * (i / 10) : null));
    const s = summariseRun(frames, { hostSlowdown: 4 });
    expect(percentile([0, 10], 0.95)).toBeCloseTo(9.5);
    expect(s.cpuMs.p95).toBeCloseTo(9.5);
    expect(s.gpuSamples).toBe(51);
    expect(s.gpuSpanMs.p95).toBeCloseTo(19);
    expect(s.bound).toBe('gpu');
    expect(s.frameCostP95Ms).toBeCloseTo(19);
    expect(s.projectedP95Ms).toBeCloseTo(76);
    expect(s.passes['raster-tiles']!.p95).toBeCloseTo(9.5);
    // An unknown subpass is kept under its own name.
    expect(s.passes.newPassMs!.n).toBe(51);
  });

  it('counts coalesced ticks and measures intervals between rendered frames only', () => {
    const frames = [frame(0, 1, null), frame(1, 0, null, false), frame(2, 1, null), frame(3, 1, null)];
    const s = summariseRun(frames);
    expect(s.coalescedFrames).toBe(1);
    expect(s.renderedFrames).toBe(3);
    // Intervals 0 -> 2 (spanning the coalesced tick) and 2 -> 3.
    expect(s.presentedIntervalMs.n).toBe(2);
    expect(s.presentedIntervalMs.p50).toBeCloseTo((33.4 + 16.7) / 2);
  });

  it('keeps the median repeat, the spread and a noise one outlier cannot widen', () => {
    const runs = [33.5, 23.8, 23.3].map((c) => ({ projectedP95Ms: c }) as RunSummary);
    const c = combineRepeats(runs);
    expect(c.projectedP95Ms).toBe(23.8);
    expect(c.spreadMs).toBeCloseTo(10.2);
    expect(c.noiseMs).toBeCloseTo(0.5);
    expect(c.repeatCostsMs).toEqual([23.3, 23.8, 33.5]);
    expect(c.repeats).toBe(3);
  });
});

describe('gate', () => {
  it('passes within budget and records an open miss without failing', () => {
    expect(gate(results(12), budgets).cells[0]!.status).toBe('pass');
    const miss = gate(results(20), budgets);
    expect(miss.cells[0]!.status).toBe('open-miss');
    expect(miss.ok).toBe(true);
  });

  it('fails a newly broken budget', () => {
    const ev = gate(results(17), budgets, results(16));
    expect(ev.cells[0]!.status).toBe('newly-broken');
    expect(ev.ok).toBe(false);
  });

  it('fails a regression beyond the noise band, and not within it', () => {
    expect(gate(results(22.1), budgets, results(20)).cells[0]!.status).toBe('regression');
    expect(gate(results(21.9), budgets, results(20)).cells[0]!.status).toBe('open-miss');
    // A noisy baseline widens the band: 3 x 1 ms noise beats 10 % of 20 ms.
    const noisy = results(20);
    noisy.scenarios.orbit!.desktop!.noiseMs = 1;
    expect(gate(results(22.9), budgets, noisy).cells[0]!.status).toBe('open-miss');
    expect(gate(results(23.1), budgets, noisy).cells[0]!.status).toBe('regression');
  });

  it('applies a tier\'s own regression fraction', () => {
    const mobile = (cost: number): Results => ({
      scenarios: { orbit: { mobile: { projectedP95Ms: cost } as RunSummary } },
    });
    // 30 % of 40 ms: 51 ms is within the band, 53 ms is not.
    expect(gate(mobile(51), budgets, mobile(40)).cells[0]!.status).toBe('open-miss');
    expect(gate(mobile(53), budgets, mobile(40)).cells[0]!.status).toBe('regression');
  });

  it('never gates or counts an informational tier', () => {
    const ev = gate(results(80), budgets, results(10));
    const info = ev.cells.find((c) => c.tier === 'mobile_lowcontent')!;
    expect(info.informational).toBe(true);
    expect(ev.total).toBe(1);
    expect(ev.cells.find((c) => c.tier === 'desktop')!.status).toBe('newly-broken');
  });
});
