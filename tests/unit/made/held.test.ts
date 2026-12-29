/** Places that wait on another branch: none of them opens here, by any name, and the makers' core holds nothing of them. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { NoScene, aboutScene } from '../../../src/made/core';
import { PICTURES } from '../../../src/made/pictures';
import { VIEWS } from '../../../src/made/stage';
import { SYSTEMS, systemOf } from '../../../src/photometric/body/living/scenes';

const FINDS = 'ladder dry-boat two-suns ice-door last-shore teapot bead three-hearths nines red-stone uneven-steps ranks five-spots pegs low-stone slice far-garden helmet hexes two-fell eighty-one square-paths crossing all-the-way five-worlds slow-stones low-wall pots'.split(' ');
const NOT_DRAWN = 'one-lamp two-ends slower-inward leaving-cloud hooded-lamps missing-beats afternoon-people outer-vault veiled-hollow threes fifth-berth parked-twelve scrape long-name two-clocks needle-shade copying-sea warm-ice leaf-twice lamps-out'.split(' ');
const SYSTEM = 'arches scrapyard far-ice morning-launch crew-stays turned-round short-visit small-station crew-face crew-line-up crew-window crew-flag crew-tree crew-table crew-outside crew-faces crew-kin crew-dials'.split(' ');
it('opens none by name, and lists none', () => {
  for (const id of [...FINDS, ...NOT_DRAWN, ...SYSTEM]) { expect(systemOf(`made ${id}`), id).toBeNull(); expect(PICTURES.some(p => p[0] === id), id).toBe(false); expect(id in VIEWS, id).toBe(false); }
  expect(PICTURES.filter(p => p[1].startsWith('finds ')).map(p => p[0])).toEqual(['sorting', 'fair-race', 'long-table', 'lines-not-there', 'fallen-wood']);
  expect(SYSTEMS.filter(s => /^(made|work) /.test(s.id))).toEqual([]);
});
it('has no maker of them in the core, and says so plainly', () => {
  for (const id of ['two-fell', 'nines', 'ladder']) expect(() => aboutScene(`finds ${id}`)).toThrow(NoScene);
  for (const line of ['little arches', 'little launch flight=little/f10.txt', 'green lineup', 'finds pots']) expect(() => aboutScene(line)).toThrow(/cannot be made: unknown to the makers, or too large/);
  // It goes on after that.
  expect(aboutScene('finds fair-race').shapes).toBeGreaterThan(0);
}, 120_000);
it('has none of their names, records or words in its file', () => {
  const file = readFileSync(new URL('../../../src/made/made.wasm', import.meta.url), 'latin1');
  for (const word of [...FINDS.filter(f => f.includes('-')), 'little/', 'green/', 'tupple', 'engineer', 'bell jar', 'pea green', 'skin, throat', 'undyed canvas']) expect(new RegExp(`(?<![a-z])${word}`).test(file), word).toBe(false);
});
