import { afterEach, expect, it, vi } from 'vitest';
import { firstGalaxy } from '../../../../src/session/galaxy/start';
import { wishName } from '../../../../src/session/galaxy/search';
import { homedDesigns } from '../../../../src/session/worlds/design/home';
import { keptHome } from '../../../../src/session/worlds/design/homes';
import kept from '../../../../src/session/worlds/design/homes.gen.json';
import { keyOf, openCatalogue, placeOf } from '../../../../src/universe/catalogue';
import { TODAY } from '../../../../src/universe/time/now';
import { valueOf } from '../../names/value';

const meadow = homedDesigns().find(({ name }) => name === 'place-l-meadow')!.home.wish;
afterEach(() => { vi.unstubAllGlobals(); });

it('holds the galaxy that the search finds', async () => {
  const sky = openCatalogue({ seed: 11 }), found = valueOf(await firstGalaxy(meadow.start, TODAY, choice => sky.pick(choice, placeOf(meadow.fromMpc)), () => false));
  expect(kept.seeds['11'][wishName(meadow) as keyof typeof kept.seeds['11']]).toBe(keyOf(found));
}, 300_000);

it('gives no home that was found by other laws than those of the page', () => {
  expect(keptHome(11, wishName(meadow))).toBeTypeOf('string');
  vi.stubGlobal('__ALMAGEST_HOME_LAWS__', kept.laws);
  expect(keptHome(11, wishName(meadow))).toBeTypeOf('string');
  vi.stubGlobal('__ALMAGEST_HOME_LAWS__', 'another');
  expect(keptHome(11, wishName(meadow))).toBeUndefined();
});
