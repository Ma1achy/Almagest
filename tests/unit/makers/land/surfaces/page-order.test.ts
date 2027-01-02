import { expect, it } from 'vitest';
import { basis, scale, unit, type Vector3 } from '../../../../../src/makers/land/surfaces/core';
import { FIELDS, WORLDS, macro, type World } from '../../../../../src/makers/land/surfaces/worlds';
import { CHANNELS, Patch } from '../../../../../src/makers/land/surfaces/relief/height';

const WIDE_M = 3e5;
const open = (w: World, at: Vector3, texel: number) => new Patch(w, scale(at, w.R), 20 * texel, texel);
const edges = (patch: Patch) => patch.craters.map(k => k.lavaN1);
const basinsThatWideLeaves = open({ ...WORLDS.moon }, [1, 0, 0], WIDE_M).craters.filter(k => k.R < WIDE_M).slice(0, 3).map(k => unit(k.c));
function read(patch: Patch, at: Vector3) {
  const [e, n] = basis(at), m = new Float64Array(FIELDS), out = { h: 0, c: new Float64Array(CHANNELS) }, rows: number[][] = [];
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) {
    const k = patch.texel / patch.w.R, d = unit([0, 1, 2].map(a => at[a]! + k * (i * e[a]! + j * n[a]!)) as Vector3);
    macro(patch.w, d, m);
    patch.at(d, m, out);
    rows.push([out.h, ...out.c]);
  }
  return rows;
}

it('makes a page of the Moon the same, whichever page of another width came first, and changes none that is held', () => {
  expect(basinsThatWideLeaves).toHaveLength(3);
  for (const at of basinsThatWideLeaves) {
    const first = { ...WORLDS.moon }, second = { ...WORLDS.moon };
    const wide = open(first, at, WIDE_M), held = edges(wide), alone = read(wide, at), fine = open(first, at, 2000);
    expect(edges(wide)).toEqual(held);
    expect(read(wide, at)).toEqual(alone);
    const fineAlone = open(second, at, 2000), wideAfter = open(second, at, WIDE_M);
    expect(edges(wideAfter)).toEqual(held);
    expect(read(wideAfter, at)).toEqual(alone);
    expect(read(fine, at)).toEqual(read(fineAlone, at));
  }
});
