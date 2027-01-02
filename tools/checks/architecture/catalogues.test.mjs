import { expect, it } from 'vitest';
import { cataloguePlaces } from './catalogues.mjs';

const found = (file, text) => cataloguePlaces(new Map([[file, text]])).length;

it('finds each of the five ways in which a thread came to hold a second catalogue', () => {
  for (const [file, text] of [
    ['src/kinds/cosmos/primordial/web/map.ts', '  () => ({ seed, sky: openCatalogue({ seed, causes, fieldRoom: 70e6, hostRoom: 12e6 }) }));'],
    ['src/universe/catalogue/here.ts', 'const skyOf = (seed, causes) => skies.getOrMake(catalogueKey(seed, causes), () => openCatalogue({ seed, causes }));'],
    ['src/search/distance/addressed.ts', '  return skies.getOrMake(JSON.stringify([seed, how]), () => openCatalogue({ seed, causes: galaxiesOf(how) }));'],
    ['src/makers/shared/light/resolve.ts', '  return CATALOGUE_CACHE.getOrMake(seed, () => openCatalogue({ seed }));'],
    ['src/session/ages/verb.ts', '  if (!sky) skies.set(key, sky = openCatalogue({ seed, causes }));'],
  ]) expect(found(file, text), file).toBe(1);
});
it('leaves the home, the worker that serves an edited catalogue, tests and takers of the shared one alone', () => {
  expect(found('src/universe/catalogue/shared.ts', 'openCatalogue({ seed })')).toBe(0);
  expect(found('src/universe/serve.ts', 'sky = openCatalogue(args[0] as Options)')).toBe(0);
  expect(found('tests/unit/universe/index.test.ts', 'openCatalogue()')).toBe(0);
  expect(found('src/search/service.ts', 'new Finder(catalogueOf(seed), seed)')).toBe(0);
});
