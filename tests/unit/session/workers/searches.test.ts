import { afterEach, expect, it, vi } from 'vitest';
import { resolveLightAddress } from '../../../../src/makers/shared/light/resolve';
import { observation } from '../../../../src/session/web/observation';
import { webFace } from '../../../../src/session/web/around';
import { galaxyAt } from '../../../../src/session/ages/verb';
import { mpcOf } from '../../../../src/universe/catalogue';
import { keepOffCatalogue } from '../../../../src/universe/catalogue/access';
import { NONE } from '../../../../src/universe/common';
import { valueOf } from '../../names/value';

const address = '10/273/448/247/0', told = vi.fn();
afterEach(() => { keepOffCatalogue(() => {}); told.mockClear(); });

async function bothWays<T>(read: () => T | Promise<T>) {
  const before = await read();
  keepOffCatalogue(told);
  const after = await read();
  expect(told, 'the search is told').toHaveBeenCalled();
  expect(after).toEqual(before);
  return after;
}

it('tells where the web searches on the page, and answers the same', async () => {
  const near = await bothWays(async () => {
    const asked = { address, moment: 0n }, { eye } = valueOf(observation({ seed: 1, how: NONE })(asked));
    return valueOf(await webFace({ seed: 1, how: NONE }).of(asked)).galaxies(mpcOf(eye.place), 2, 8);
  });
  expect(near.length).toBeGreaterThan(0);
});

it('tells where the ages of a galaxy are searched for on the page, and answers the same', async () => {
  // source: census/galaxy.ts, a path is two functions made anew for each answer, so what they tell is compared and not they themselves
  const redshifts = [0, .5, 2, 8];
  const grown = await bothWays(() => {
    const { address: at, name, path: { mass, slope, ...path }, from } = galaxyAt(1, address)!;
    return { at, name, from, path, masses: redshifts.map(z => mass(z)), slopes: redshifts.map(z => slope(z)) };
  });
  expect(grown.masses[0]).toBeGreaterThan(grown.masses[3]!);
});

it('tells where the light of a galaxy is searched for on the page, and answers the same', async () => {
  await bothWays(() => valueOf(resolveLightAddress('galaxy:' + address, 0n, { seed: 1 })));
});
