/**
 * The arms of a galaxy wind alike (`armsAuto`, ADR 0106): v21 gives each arm its own pitch, so two
 * arms drift apart with radius and often bunch on one side; with the flag they keep to opposite sides.
 */
import { describe, expect, it } from 'vitest';
import { DEF } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { armPhaseCpu } from '../../src/model/curves';
import { makeVariation } from '../../src/model/variation';
import { META } from './support/vectors';

/** how far arm 1 is from exactly opposite arm 0 at radius R, degrees (0 to 180) */
function off(preset: string, seed: number, armsAuto: number, R: number): number {
  const P = presetParams(preset, seed, { armsAuto });
  const V = makeVariation(P, META);
  const d = ((armPhaseCpu(P, V, R, 1) - armPhaseCpu(P, V, R, 0)) * 180) / Math.PI;
  return Math.abs(((((d + 180) % 360) + 360) % 360) - 180);
}

describe('armsAuto', () => {
  it('is off in the core, so v21 stays as it is', () => {
    expect(DEF.armsAuto).toBe(0);
    const a = makeVariation(presetParams('Grand design', 7), META);
    const b = makeVariation(presetParams('Grand design', 7, { armsAuto: 0 }), META);
    expect(b.arms).toEqual(a.arms);
  });

  it('changes the later arms by their pitch, and halves every arm phase wobble', () => {
    const a = makeVariation(presetParams('Grand design', 7), META).arms;
    const b = makeVariation(presetParams('Grand design', 7, { armsAuto: 1 }), META).arms;
    expect(b[0]?.pitch).toBe(a[0]?.pitch);
    expect(b[1]?.pitch).not.toBe(a[1]?.pitch);
    // nothing else of an arm changes but the size of its phase wobble
    for (const k of [0, 1])
      expect({ ...b[k], pitch: 0, phase: 0 }).toEqual({ ...a[k], pitch: 0, phase: 0 });
    expect(Math.abs(b[1]?.phase ?? 0)).toBeLessThan(Math.abs(a[1]?.phase ?? 0));
  });

  it('keeps two arms near opposite out to the edge of the disc, where v21 bunches them', () => {
    for (const preset of ['Grand design', 'Barred spiral']) {
      const v21: number[] = [];
      const kept: number[] = [];
      for (let seed = 1; seed <= 200; seed++) {
        if (presetParams(preset, seed).arms !== 2) continue;
        v21.push(off(preset, seed, 0, 2));
        kept.push(off(preset, seed, 1, 2));
      }
      const q = (a: number[], p: number) =>
        [...a].sort((x, y) => x - y)[Math.floor(a.length * p)] ?? 0;
      // v21: arms often most of the way round from opposite; the flag: a few tens of degrees at the tail
      expect(q(v21, 0.9)).toBeGreaterThan(100);
      expect(q(kept, 0.5)).toBeLessThan(15);
      expect(q(kept, 0.9)).toBeLessThan(35);
      expect(Math.max(...kept)).toBeLessThan(65);
    }
  });
});
