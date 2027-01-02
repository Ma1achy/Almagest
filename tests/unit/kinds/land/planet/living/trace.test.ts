import { describe, expect, it } from 'vitest';
import { depthAt } from '../../../../../../src/core/physics/light/gas/depths';
import { drops, soaks, takenAt } from '../../../../../../src/makers/land/planet-sites/living/gas';
import { airColumn } from '../../../../../../src/makers/land/planet-sites/living/column';
import { WORLDS } from '../../../../../../src/makers/land/planet-sites/living/record';
import { DRY, listOf } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
void depthAt;

describe('the trace of a living planet', () => {
  it('leaves the rows of dry ground as they were', () => expect(listOf({})).toBe(DRY));
});

describe('gases, water and drops by wavelength', () => {
  const p = WORLDS.wet, { scaleM, at } = airColumn(p), down = (um: number) => { let s = 0; for (let h = 50; h < 60000; h += 100) s += 100 * takenAt(p, scaleM, h, at(h), um); return s; };
  it('are clear in the visible and at 10 um and a few cm, shut at 2.7, 6.3 and 15 um and in the far infrared', () => {
    for (const um of [0.45, 0.55, 1.65, 2.2]) expect(down(um)).toBeLessThan(0.15);
    expect(down(10.8)).toBeLessThan(0.7); expect(down(3e4)).toBeLessThan(0.05);
    for (const um of [2.7, 6.3, 15, 100, 0.25]) expect(down(um)).toBeGreaterThan(5);
  });
  it('make water dark in the near infrared and clear in the blue', () => { expect(soaks(0.45)).toBeLessThan(0.05); expect(soaks(1)).toBeGreaterThan(20); expect(soaks(10)).toBeGreaterThan(1e4); });
  it('let radio through cloud, and keep the visible', () => { expect(drops(0.55).keeps).toBeGreaterThan(0.95); expect(drops(3).keeps).toBeLessThan(0.3); expect(drops(3e4).depth).toBeLessThan(0.02); expect(drops(11).depth).toBeGreaterThan(0.3); });
});
