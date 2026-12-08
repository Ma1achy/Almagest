/**
 * A natural bar (`barAuto`, ADR 0109): v21's bar is a third to a half of a real one's length and
 * holds more of the light; with the flag the bar is 1–1.7 scale lengths, the arms start at its end
 * and it holds 10–20% of the light.
 */
import { describe, expect, it } from 'vitest';
import { barLenOf, DEF } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { buildScene } from '../../src/model/scene';
import { META } from './support/vectors';

describe('barAuto', () => {
  it("is off in the core, and the bar is v21's", () => {
    expect(DEF.barAuto).toBe(0);
    expect(barLenOf({ barLen: 0.45, barAuto: 0 })).toBe(0.45);
  });

  it('puts the default bar at a real length (about 1.2) and holds the longest to 1.7', () => {
    expect(barLenOf({ barLen: 0.45, barAuto: 1 })).toBeGreaterThan(1.1);
    expect(barLenOf({ barLen: 0.45, barAuto: 1 })).toBeLessThan(1.3);
    expect(barLenOf({ barLen: 0.9, barAuto: 1 })).toBe(1.7);
  });

  it("sets the sampler's bar, the arms' start and the bar's share of the stars from it", () => {
    const at = (barAuto: number) => {
      const P = presetParams('Barred spiral', 7, { barAuto });
      const G = buildScene(P, META).galaxy.g;
      return { P, G, bar: (G.c_bar - G.c_halo) / G.tot };
    };
    const v21 = at(0);
    const nat = at(1);
    expect(v21.G.bar_len).toBeCloseTo(v21.P.barLen, 5);
    expect(nat.G.bar_len).toBeCloseTo(barLenOf(nat.P), 5);
    expect(nat.G.bar_len).toBeGreaterThan(2 * v21.G.bar_len);
    // the arms start at the bar's end
    expect(nat.G.arm_r0).toBeCloseTo(nat.G.bar_len, 5);
    expect(nat.G.arm_inner).toBeCloseTo(nat.G.bar_len, 5);
    // 10-20% of the light, from v21's 25-30%
    expect(v21.bar).toBeGreaterThan(0.2);
    expect(nat.bar).toBeGreaterThan(0.1);
    expect(nat.bar).toBeLessThan(0.2);
  });
});
