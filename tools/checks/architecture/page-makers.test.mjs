import { expect, it } from 'vitest';
import { barePage, read } from '../rules.mjs';
import { listed, unmarked } from './page-makers.mjs';

const file = 'src/makers/globe.ts', maker = { what: 'globe', name: 'globeSteps', file };
const found = (own, caller = '') => unmarked(new Map([[file, own], ['src/app/part.ts', caller]]), [maker]);

it('finds a maker of a world that is called without its mark, and none that marks itself or is called inside the mark', () => {
  const plain = 'export function* globeSteps(p) { yield; }';
  expect(found(plain, 'globeSteps(p);')).toEqual([{ what: 'globe', places: ['src/app/part.ts:1'] }]);
  expect(found(plain, "dearSteps('globe', key, globeSteps(p));")).toEqual([]);
  expect(found(plain, "dearSteps('crust', key, globeSteps(p));")).toHaveLength(1);
  expect(found("export function globeSteps(p) { return dearly('globe', key, () => 1); }", 'globeSteps(p);')).toEqual([]);
  expect(found('export function other() {}')[0].places[0]).toMatch(/there is no globeSteps/);
});
it('has the mark on every maker of a world but those not mended yet, and that list only shrinks', () => {
  const { makers, unmarkedToday, onThePageToday } = listed(), open = unmarked(read('.'), makers);
  expect(open.map(({ what }) => what).sort(), open.map(({ what, places }) => `${what}: ${places.join(', ')}`).join('\n')).toEqual([...unmarkedToday].sort());
  // source: OURS, the breaches measured on the page on 31 December 2026. A name goes when it is mended; none is added
  expect(['globe', 'crust', 'climate over the ground', 'ages of a system', 'births of a system', 'light of an air', 'loss in a leaf']).toEqual(expect.arrayContaining(onThePageToday));
  expect(makers.map(({ what }) => what)).toEqual(expect.arrayContaining(onThePageToday));
});
it('loads no more makers of a world with the first load of the page than the list allows, and the list names none that has left', () => {
  const { firstFiles } = barePage(read('.')), { makers, loadedFirstToday } = listed();
  expect(makers.filter(({ file }) => firstFiles.includes(file)).map(({ what }) => what)).toEqual(loadedFirstToday);
});
