import { valueOf } from '../../../../names/value';
import { describe, expect, it } from 'vitest';
import { soilAt } from '../../../../../../src/kinds/land/planet/land/ground/soil';
import { bedOf } from '../../../../../../src/kinds/life/microscopic/ground/bed';
import { sandUnder } from '../../../../../../src/kinds/life/microscopic/ground/index';
import { address, lay, OLD_BED, sandIn, sandNamed } from '../../../../../../src/kinds/life/microscopic/sand';
import { smallFrameId } from '../../../../../../src/makers/built/made/small/thing';
import { ladderOf, keyPage } from '../../../../../../src/makers/built/made/small/ladder';
import { laid } from '../../../../../../src/kinds/life/microscopic/view/pages';

const MARS = { seed: 7, gravity: 3.71, oldestGyr: 3.9 }, R = 3.39e6;
describe('the sand of a place', () => {
  it('is what the ground breaks down to', () => {
    const beach = bedOf({ of: [['sandstone', 1]], water: 0 }, 3, 1)!, dark = bedOf({ of: [['dark sand', 1]], water: 0 }, 3)!;
    for (const b of [beach, dark]) { expect(b.share.reduce((a, x) => a + x, 0)).toBeCloseTo(1, 12); expect(b.share[0]).toBeGreaterThanOrEqual(0.019); }
    expect(beach.share[0]).toBeGreaterThan(0.6); expect(beach.share[3]).toBeGreaterThanOrEqual(0.03); expect(dark.share[4]).toBeGreaterThan(0.3); expect(dark.share[3]).toBe(0);
    expect(bedOf({ sent: [0.37, 0.29, 0.20], water: 0 }, 3)!.share[0]).toBeGreaterThan(0.7); expect(bedOf({ sent: [0.05, 0.05, 0.05], water: 0 }, 3)!.share[4]).toBeGreaterThan(0.3);
    expect(bedOf({ of: [['snow', 0.8], ['basalt', 0.2]], water: 0 }, 3)).toBeNull(); expect(bedOf({ sent: [0.9, 0.9, 0.9], water: 0 }, 3)).toBeNull(); expect(bedOf({ of: [['sandstone', 1]], water: 1 }, 3)).toBeNull();
  });
  it('is asked of the ground the picture has, and comes back by its name alone', () => {
    const up: [number, number, number] = [0.4, -0.5, 0.77], l = Math.hypot(...up), d = up.map(x => x / l) as typeof up, soil = soilAt(MARS, R, d)!; expect(soil.of!.reduce((a, [, w]) => a + w, 0)).toBeCloseTo(1, 6);
    const make = (v: typeof up) => sandIn('mars', MARS, R, v, seed => bedOf(soil, seed))!, a = make(d), b = make([d[0] + 2e-9, d[1], d[2]]), c = make([d[0] + 1e-5, d[1], d[2]]);
    expect(b).toEqual(a); expect(c.bed!.seed).not.toBe(a.bed!.seed); expect(sandNamed('mars', MARS, R, a.name!)).toEqual(a); expect(smallFrameId('x', a)).toBe('x/' + a.name); expect(Math.hypot(...a.up.map((x, i) => x - d[i]!)) * R).toBeLessThan(0.3);
    expect(sandUnder({ id: 'mars', land: MARS, radiusM: R } as never, d, 10, soil)).toEqual(a);
    expect(sandUnder({ id: 'mars', land: MARS, radiusM: R } as never, d, 10, null)).toBeNull();
    for (const bad of ['sand', 'sand@1.2.3', 'sand@9.0.0.1000.0.0.0.0.0', 'sand@1.0.0.10.0.0.0.0.0']) expect(sandNamed('mars', MARS, R, bad)).toBeNull();
  });
  it('has a way down in every sand, also where quartz is rare', () => {
    const rare = { seed: 5, share: [0.02, 0.25, 0.43, 0, 0.28, 0.02] as const }; expect(Number.isFinite(valueOf(address(rare)).org[2])).toBe(true); expect(valueOf(address(rare)).axis[2]).toBeGreaterThan(0.5);
    const l = ladderOf({ id: 'sand', bed: rare }), p = keyPage(l, l.stages[1]!, 34, { x: 0, y: 0, corners: [[-1e-7, 0], [1e-7, 0]], field: 2e-7 }); expect(p.bed).toBe(rare); expect([p.w, p.h]).toEqual([320, 240]);
    const s = lay(rare, 3000); expect(s.target).toBeGreaterThanOrEqual(0); const m = laid({ bed: OLD_BED, field: 1950 }); expect(m.grains.length).toBe(4 * m.ids.length); expect(m.shape.length).toBe(11); expect(m.grid.length).toBeGreaterThan(m.shape[7]!);
  });
});
