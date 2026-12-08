/**
 * A bound orbit with mass-aware friction (`orbitAuto`, ADR 0111): v21's default encounter is
 * parabolic with no friction, so the pair flies past and never returns; with the flag it is bound,
 * returns and merges, and a minor merger sinks more slowly than an equal one.
 */
import { describe, expect, it } from 'vitest';
import { DEF } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { circularSpeed } from '../../src/fallback/kernels/merger';
import { describeMerger, frictionOf, mergerParamsOf } from '../../src/sim/merger';

/** the cores' separation at the horizon's end and its smallest value after the first pericentre */
function separations(extra: Record<string, number>) {
  const d = describeMerger(presetParams('Merger: the Mice', 7, { mHorizon: 12, ...extra }));
  const ph = d.track.future;
  const n = ph.steps;
  const sep = (k: number) =>
    Math.hypot(
      (ph.pos[k * 6] ?? 0) - (ph.pos[k * 6 + 3] ?? 0),
      (ph.pos[k * 6 + 1] ?? 0) - (ph.pos[k * 6 + 4] ?? 0),
      (ph.pos[k * 6 + 2] ?? 0) - (ph.pos[k * 6 + 5] ?? 0),
    );
  let min = Infinity;
  for (let k = Math.floor(n * 0.05); k <= n; k++) min = Math.min(min, sep(k));
  return { end: sep(n), min };
}

describe('orbitAuto', () => {
  it("is off in the core, and the friction is v21's", () => {
    expect(DEF.orbitAuto).toBe(0);
    const p = mergerParamsOf(presetParams('Merger: the Mice', 7));
    expect(frictionOf(p, p.mRatio)).toBe(p.mFriction * 0.35);
  });

  it('flies past without it, and returns and merges with it', () => {
    const v21 = separations({});
    const auto = separations({ orbitAuto: 1 });
    expect(v21.end).toBeGreaterThan(8);
    expect(auto.end).toBeLessThan(0.5 * v21.end);
  });

  it('sinks a small satellite more slowly than an equal one', () => {
    const f = (mRatio: number) =>
      frictionOf(
        mergerParamsOf(presetParams('Merger: the Mice', 7, { orbitAuto: 1, mRatio })),
        mRatio,
      );
    expect(f(0.15)).toBeLessThan(0.25 * f(1));
  });
});

describe("the test stars' rotation curve (ADR 0111)", () => {
  const curve = (extra: Record<string, number>) => {
    const d = describeMerger(presetParams('Merger: the Mice', 7, extra));
    const G = d.gals[0];
    return [0.64, 1, 1.5, 2, 3].map((r) => circularSpeed(G, r));
  };

  it('falls by about a third from two scale lengths to three units without it', () => {
    const c = curve({ mergeAuto: 1 });
    expect(Math.min(...c) / Math.max(...c)).toBeLessThan(0.8);
  });

  it('is flat within 10% from two scale lengths out with it', () => {
    const c = curve({ orbitAuto: 1 });
    expect(Math.min(...c) / Math.max(...c)).toBeGreaterThan(0.9);
  });

  it('gives the disc stars a velocity spread, and a cold disc without it', () => {
    expect(describeMerger(presetParams('Merger: the Mice', 7)).gals[0].warm).toBe(0);
    expect(describeMerger(presetParams('Merger: the Mice', 7, { orbitAuto: 1 })).gals[0].warm).toBe(
      0.2,
    );
  });
});
