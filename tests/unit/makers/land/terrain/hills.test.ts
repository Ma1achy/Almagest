import { expect, it } from 'vitest';
import { crustFields, HillPage } from '../../../../../src/makers/land/terrain/hills';
import { field, sampleFields } from '../../../../../src/makers/land/terrain/hills/layout';
import { FIELDS, macro, WORLDS } from '../../../../../src/makers/land/surfaces/worlds';
import { Rand, fbm, lost, scale } from '../../../../../src/makers/land/surfaces/core';
import { basins, exposure, stamp, type Ground } from '../../../../../src/makers/land/surfaces/relief/craters';
import { stampPatchCraters } from '../../../../../src/makers/land/terrain/craters-stamp';

it('keeps exact crust fields for an odd-sized block with negative coordinates', () => {
  const random = new Rand(93247);
  const directions = Array.from({ length: 81 }, () => random.dir());
  const fields = directions.map(() => new Float64Array(FIELDS));
  crustFields(directions, WORLDS.moon, fields);
  directions.forEach((d, i) => {
    const expected = new Float64Array(FIELDS);
    macro(WORLDS.moon, d, expected);
    expect(fields[i]).toEqual(expected);
  });
});

it('keeps both lanes, the broad prefix, missing slope and ordered stamps through a change of page', () => {
  const { R, seed, age, craters } = WORLDS.moon;
  const base = exposure(age), impacts = basins(R, base, craters!, seed + 900);
  const page = new HillPage(impacts), empty = new HillPage([]), width = sampleFields.length;
  const random = new Rand(2705);
  const points = Array.from({ length: 81 }, (_, i) => {
    const k = impacts[i % impacts.length]!;
    const p = scale(random.dir(), k.R * (i % 4));
    for (let j = 0; j < 3; j++) p[j]! += k.c[j]!;
    return p;
  });
  for (const texelM of [0.01, 1, 330, 5000, 11000, 40000]) {
    const data = new Float64Array(width * points.length);
    const run = (current: HillPage) => current.block(data, current === page ? impacts : [], texelM, 1e4,
      [45000, 160, 1.1, seed + 100, 1], [1, 0.012, 0.75, seed + 130, 0.004], 0.003, false, () => false);
    run(empty);
    points.forEach((p, i) => {
      const at = i * width;
      data.set(p, at + field.x);
      data[at + field.base] = data[at + field.n1] = base;
      data[at + field.soilM] = 2;
    });
    run(page);
    points.forEach((p, i) => {
      const g: Ground = { h: 0, n1: base, fresh: 0, cover: [], bared: 0, rubble: 0, creeps: true, blocks: { lastN1: 0.003, soilM: 2 } };
      stampPatchCraters(impacts, p, texelM, g, base, stamp, 0);
      const broad = { shortestM: 1e4, heightM: 0 };
      lost.v = 0;
      const roughM = fbm(p, 45000, 160, 1.1, texelM, seed + 100, 1, broad);
      const fineM = fbm(p, 1, 0.012, 0.75, texelM, seed + 130, 0.004);
      const expected = { roughM, broadM: broad.heightM, fineM, slope: lost.v, h: g.h, n1: g.n1, bared: g.bared, rubble: g.rubble, fresh: g.fresh };
      for (const key of Object.keys(expected) as (keyof typeof expected)[]) expect(data[i * width + field[key]]).toBe(expected[key]);
    });
  }
});

it('wraps the lattice even when the two samples straddle the signed cell limit', () => {
  const width = sampleFields.length, data = new Float64Array(width * 2);
  for (let i = 0; i < 2; i++) data[i * width + field.x] = 2 ** 31 - 0.5 + i;
  const page = new HillPage([]);
  page.block(data, [], 0.1, 1, [1, 1, 1, 7, 1], [1, 1, 1, 8, 1], 0, true, () => false);
  for (let i = 0; i < 2; i++) {
    const x = data[i * width + field.x]!;
    expect(data[i * width + field.roughM]).toBe(fbm([x, 0, 0], 1, 1, 1, 0.1, 7, 1));
  }
});
