import { expect, it, vi } from 'vitest';
import { atAge, crustCause, crustOf } from '../../../../../src/makers/land/planet-sites/living/crust';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import * as geology from '../../../../../src/makers/land/terrain/geology';

it('reads each crust node once in row order and keeps plate numbers and elevation history', () => {
  const { CRUST } = geology;
  let previous = -1, rows = 0;
  const data = new Float32Array(CRUST.all * 2);
  data[CRUST.h] = -12;
  data[CRUST.uplift] = 6;
  data[CRUST.all + CRUST.plate] = 7;
  data[CRUST.all + CRUST.uplift] = 81;
  const nodes = new Proxy(data, {
    get(target, key) {
      if (typeof key === 'string' && Number.isInteger(Number(key))) {
        const row = Math.floor(Number(key) / CRUST.all);
        if (row !== previous) rows++;
        previous = row;
      }
      return Reflect.get(target, key);
    },
  });
  const maps = vi.spyOn(geology, 'crustMaps').mockImplementation((_, coarse, fine) => {
    const cells = 6 * (coarse + 1) ** 2;
    const ages = new Float32Array(1 + 9 + 2 * cells);
    ages.set([10, 1]);
    ages.set([3, -40, 5, 50], 10);
    return { coarse, fine, nodes, ages, plates: new Float32Array(geology.PLATE_ROW), vents: new Float32Array(), edges: new Float32Array() };
  });
  const sort = vi.spyOn(Float32Array.prototype, 'sort');
  try {
    const crust = crustOf({ ...WORLDS.wet, tectonics: crustCause(WORLDS.wet) }, 6.2e6);
    expect(rows, 'Read all fields together before advancing to the next node').toBe(2);
    expect([...crust.h]).toEqual([-12, 0]);
    expect([...crust.range]).toEqual([0, 1]);
    expect([...crust.plate]).toEqual([0, 7]);
    const age = crust.ages.list[0]!;
    expect(age.ago).toBe(10);
    expect(age.turn[0]).toBe(1);
    expect([...age.plate.slice(0, 2)]).toEqual([3, 5]);
    expect([...age.h.slice(0, 2)]).toEqual([-40, 50]);
    expect(sort).not.toHaveBeenCalled();
    const cloned = structuredClone({ ...crust, ages: { n: crust.ages.n, list: [age] } });
    const towardsFirst: [number, number, number] = [1, -1, -1];
    expect(atAge(cloned, towardsFirst, 10)).toEqual({ plate: 3, h: -40 });
    expect(atAge(cloned, towardsFirst, 10)).toEqual({ plate: 3, h: -40 });
    expect(sort).toHaveBeenCalledTimes(1);
    const saved = { ...cloned, ages: { n: crust.ages.n, list: [{ ...age, sea: 0 }] } };
    expect(atAge(saved, towardsFirst, 10)).toEqual({ plate: 3, h: -40 });
    expect(sort).toHaveBeenCalledTimes(1);
  } finally {
    sort.mockRestore();
    maps.mockRestore();
  }
});

it('packs each overlapping vent once per cell in input order', () => {
  const vents = Float32Array.of(1, 0, 0, 2, 1, 0, 2000, 100, 1, 0, 0, 3, 1, 0, 2000, 100);
  const maps = vi.spyOn(geology, 'crustMaps').mockImplementation((_, coarse, fine) => ({
    coarse, fine, vents, nodes: new Float32Array(), ages: new Float32Array(),
    plates: new Float32Array(geology.PLATE_ROW), edges: new Float32Array(),
  }));
  const arrays = vi.spyOn(Array, 'from');
  try {
    const c = crustOf({ ...WORLDS.wet, tectonics: crustCause(WORLDS.wet) }, 6.2e6);
    const rows = c.start.length - 1;
    expect(arrays.mock.calls.some(([source]) => 'length' in Object(source) && Object(source).length === rows)).toBe(false);
    expect([...c.near]).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
    expect(c.start[rows]).toBe(c.near.length);
  } finally {
    arrays.mockRestore();
    maps.mockRestore();
  }
});
