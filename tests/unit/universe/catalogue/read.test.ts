import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { valueOf } from '../../names/value';
import { openCatalogue } from '../../../../src/universe/catalogue';
import { keepOffCatalogue } from '../../../../src/universe/catalogue/access';
import { catalogueAddress } from '../../../../src/universe/catalogue/address';
import { searchesHere } from '../../../../src/universe/catalogue/here';
import { readCatalogueRecord, readGalaxyAge, supplyCatalogue } from '../../../../src/universe/catalogue/read';
import { NONE } from '../../../../src/universe/common';
import { nowIn } from '../../../../src/universe/time/now';

const address = valueOf(catalogueAddress('10/273/448/247/0')), ask = { seed: 1, how: NONE, address };
const refused = vi.fn();
beforeEach(() => { keepOffCatalogue(refused); });
afterEach(() => { refused.mockClear(); keepOffCatalogue(() => {}); supplyCatalogue(searchesHere()); });

it('says by name that no reader was given, and searches nothing', async () => {
  supplyCatalogue(undefined);
  expect(await readCatalogueRecord({ ...ask, now: nowIn(NONE) })).toMatchObject({ ok: false, error: { kind: 'no-reader', address } });
  expect(await readGalaxyAge({ ...ask, moment: 0n })).toMatchObject({ ok: false, error: { kind: 'no-reader', address } });
  expect(refused).not.toHaveBeenCalled();
});

it('tells each search of hosts where none may run', () => {
  valueOf(openCatalogue({ seed: 1 }).recordNow(address, nowIn(NONE).eta));
  expect(refused).toHaveBeenCalled();
});
