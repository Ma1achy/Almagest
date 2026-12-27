import { describe, expect, it } from 'vitest';
import { K } from '../../../../src/makers/craft/stuff';
import { onSite } from '../../../../src/engine/scene';
import { MESHES, areas, build } from '../../../../src/kinds/space-station/form';
import { spaceStation, stationItem, stationNow, stationOf } from '../../../../src/kinds/space-station/index';
import { area, held, sizes } from '../../makers/craft/measure';

const OFF = spaceStation.levels.map(l => l.error(stationNow()).lengthM), dim = { sunWm2: 590, shade: .3 }, place = onSite(0, [0, 0, 0], 0).place;
describe('a space station', () => {
  it('has the cells that its power asks for, and the plates that its heat does', () => {
    for (const s of [stationNow(), stationOf(1), stationOf(2, dim)]) {
      const a = areas(s); expect(a.powerW).toBe(s.crew * s.eachW + s.workW);
      for (const off of OFF.slice(1)) { const c = 4 * area(build(s, 'wing', off), K.cell) / a.cellsM2; expect(c).toBeGreaterThan(.98); expect(c).toBeLessThan(1.05); }
      // Each leaf has two faces and thin edges.
      expect(4 * area(build(s, 'cooler', OFF[4]!), K.cooler) / 2 / a.plateM2).toBeCloseTo(1, 1);
    }
    expect(areas(stationOf(2, dim)).cellsM2).toBeGreaterThan(1.8 * areas(stationOf(2)).cellsM2);
  });
  it('keeps every mesh inside the balls of its groups, at every level', () => { for (const s of [stationNow(), stationOf(1), stationOf(5, dim)]) held(spaceStation, stationItem(0, place, s), MESHES); });
  it('fits the store at its finest, and gets lighter with distance', () => { sizes(spaceStation, stationNow(), MESHES); });
  it('is another one for another seed, and the same for the same', () => { expect(stationOf(3)).toEqual(stationOf(3)); expect(stationOf(3)).not.toEqual({ ...stationOf(4), seed: 3 }); });
});
