/**
 * A natural disc (`discAuto`, ADR 0108): the arms run to 3–4 scale lengths and fade out over one,
 * the stars' radial profile stays exponential where they end, and the disc truncates smoothly.
 * v21's arms end at 2.1–2.7 with a hard 0.4 fade, and the arms' share of the stars leaves a step
 * in the surface density there.
 */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { Cls, SAMPLE_WORDS, runStipple } from '../../src/fallback/kernels/stipple';
import { buildScene } from '../../src/model/scene';
import { META } from './support/vectors';

const ONLY_DISC = {
  lines: 0,
  knots: 0,
  envelope: 0,
  starMix: 0,
  field: 0,
  fgstars: 0,
  halo: 0,
  bulge: 0.02,
  bar: 0,
  ring: 0,
  arms: 2,
  armStrength: 0.8,
};

/** the radii of the disc's stars over a few seeds, in scale lengths */
function radii(discAuto: number): number[] {
  const out: number[] = [];
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const P = presetParams('Grand design', seed, { ...ONLY_DISC, discAuto });
    const G = buildScene(P, META).galaxy;
    const s = runStipple(G);
    for (let i = 0; i < s.n; i++) {
      const o = i * SAMPLE_WORDS;
      if ((s.u32[o + 3] ?? 0) === Cls.none) continue;
      out.push(Math.hypot(s.f32[o] ?? 0, s.f32[o + 1] ?? 0));
    }
  }
  return out;
}

/** surface density × e^R over the bin [a, b): flat for an exponential disc of scale length 1 */
function flat(r: number[], a: number, b: number): number {
  const n = r.filter((x) => x >= a && x < b).length;
  const m = (a + b) / 2;
  return (n / (m * (b - a))) * Math.exp(m);
}

describe('discAuto', () => {
  const v21 = radii(0);
  const nat = radii(1);

  it("has the step at the arms' end in v21 and not in the natural disc", () => {
    // inside the arms (1.5–2.0) against past v21's arm tips (3.0–3.5), on an exponential profile
    const stepV21 = flat(v21, 3, 3.5) / flat(v21, 1.5, 2);
    const stepNat = flat(nat, 3, 3.5) / flat(nat, 1.5, 2);
    expect(stepV21).toBeLessThan(0.75);
    expect(stepNat).toBeGreaterThan(0.85);
    expect(stepNat).toBeLessThan(1.2);
  });

  it('truncates smoothly: far fewer stars past 5 scale lengths, none cut off in a line', () => {
    const past = (r: number[], a: number) => r.filter((x) => x > a).length / r.length;
    expect(past(nat, 5)).toBeLessThan(0.4 * past(v21, 5));
    // no step at the start of the fade: the bins either side agree within noise
    expect(flat(nat, 3.5, 4) / flat(nat, 3, 3.5)).toBeGreaterThan(0.5);
  });
});
