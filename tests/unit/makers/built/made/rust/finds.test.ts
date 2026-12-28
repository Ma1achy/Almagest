/** The small finds beside their old program: how many triangles it said each scene shows (finds.json, 25 December 2026). All of them with MADE_ALL=1; two in every run. */
import { expect, it } from 'vitest';
import { placesOf, shapesOf } from '../../../../../../src/makers/built/made/core';
import { PICTURES, TOO_LARGE } from '../../../../../../src/makers/built/made/pictures';
import { LISTED } from '../../../../../../src/session/worlds/made-stage';
import OLD from './finds.json';

const old = OLD as Readonly<Record<string, number>>, finds = PICTURES.filter(p => p[1].startsWith('finds ')), quick = ['fair-race', 'five-worlds'];
it('are all there, each with its old number, and none stands in the list', () => {
  expect(finds.map(p => p[0]).sort()).toEqual(Object.keys(old).sort()); expect(finds).toHaveLength(32); expect(LISTED.filter(([n]) => n in old)).toEqual([]);
});
// Two-fell has 22 million triangles of its own: more than the 4 GB a core in the browser may have. The same core as a program of the machine says its old number.
it.each(process.env.MADE_ALL ? finds.map(p => p[0]).filter(n => !TOO_LARGE.includes(n)) : quick)('%s', name => {
  const line = finds.find(p => p[0] === name)![1], s = shapesOf(line); expect(placesOf(line).reduce((a, p) => a + s[p.shape]!.triangles, 0)).toBe(old[name]);
}, 300_000);
it('has stones that have come nearer after some days, the same ones, on longer tracks', () => {
  const at = (line: string) => placesOf(line).slice(-17).map(p => Math.hypot(p.at[0], p.at[1] + 6)), a = at('finds slow-stones'), b = at('finds slow-stones days=10'), c = at('finds slow-stones days=0');
  expect(c).toEqual(a); a.forEach((d, i) => { expect(b[i]! - 1.5).toBeCloseTo((d - 1.5) * Math.exp(-0.6), 3); });
}, 300_000);
