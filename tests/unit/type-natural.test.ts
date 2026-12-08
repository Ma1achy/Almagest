/**
 * Thickness and bulge size by galaxy type (`typeAuto`, ADR 0110): a late spiral's disc is thinner
 * and its bulge smaller than an early one's, where v21 gives every galaxy the same.
 */
import { describe, expect, it } from 'vitest';
import { DEF } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { bulgeSizeByType, thicknessByType } from '../../src/model/galaxy';
import { buildScene } from '../../src/model/scene';
import { META } from './support/vectors';

describe('typeAuto', () => {
  it('is off in the core', () => {
    expect(DEF.typeAuto).toBe(0);
    const a = buildScene(presetParams('Grand design', 7), META).galaxy.g;
    const b = buildScene(presetParams('Grand design', 7, { typeAuto: 0 }), META).galaxy.g;
    expect(b.thick).toBe(a.thick);
    expect(b.bulge_a).toBe(a.bulge_a);
  });

  it("makes a late spiral thinner and an early one thicker than v21's 0.08", () => {
    const thick = (bulge: number) => 0.08 * thicknessByType(bulge);
    expect(thick(0.05)).toBeGreaterThan(0.045);
    expect(thick(0.05)).toBeLessThan(0.065);
    expect(thick(0.35)).toBeGreaterThan(0.1);
    expect(thick(0.1)).toBeLessThan(thick(0.2));
    expect(thick(0.2)).toBeLessThan(thick(0.4));
  });

  it('grows the bulge with its share, from a pseudobulge to a classical one', () => {
    expect(bulgeSizeByType(0.05)).toBeLessThan(bulgeSizeByType(0.3));
    expect(bulgeSizeByType(0.3)).toBeGreaterThan(1.7);
    const at = (typeAuto: number) =>
      buildScene(presetParams('Tightly wound', 7, { typeAuto }), META).galaxy.g;
    expect(at(1).bulge_a).toBeGreaterThan(at(0).bulge_a);
    expect(at(1).thick).not.toBe(at(0).thick);
  });
});
