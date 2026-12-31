import { expect, it } from 'vitest';
import { catalogueGalaxyLaws } from '../../../../../src/makers/cosmos/galaxy/laws/catalogue';
import { BASE_GALAXY_RECORDS, proceduralParamsFromRecord } from '../../../../../src/makers/cosmos/galaxy/laws/records';
import { galaxyRegion } from '../../../../../src/makers/shared/light/sources/galaxy-region';
import { succeeded } from '../../../../../src/core/result';
import { designKey } from '../../../../../src/universe/address/design';
import type { Take } from '../../../../../src/universe/address/faces';
import { openCatalogue } from '../../../../../src/universe/catalogue';
import { catalogueAddress } from '../../../../../src/universe/catalogue/address';
import { NONE } from '../../../../../src/universe/common';
import { TODAY } from '../../../../../src/universe/time/now';

it('lights a galaxy by the design it was given, not by the catalogue galaxy at its address', async () => {
  const address = '10/273/448/247/0', at = catalogueAddress(address);
  const found = at.ok ? openCatalogue({ seed: 1 }).recordNow(at.value, TODAY.eta) : at;
  if (!found.ok) throw Error('no galaxy at ' + address);
  const paramsOf = async (design?: number) => {
    const how = design === undefined ? NONE : { ...NONE, systems: { [designKey(address)]: design } };
    const take = (async () => succeeded(catalogueGalaxyLaws({ seed: 1, how }))) as unknown as Take;
    const region = await galaxyRegion(take, how, { address, moment: 0n }, found.value);
    if (!region.ok) throw Error('no light');
    return region.value.galaxyParams;
  };
  for (const design of [4, 6, 11]) expect(await paramsOf(design)).toEqual(proceduralParamsFromRecord(BASE_GALAXY_RECORDS[design]!));
  expect(await paramsOf()).not.toEqual(await paramsOf(4));
});
