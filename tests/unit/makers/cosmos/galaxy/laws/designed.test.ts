import { expect, test } from 'vitest';
import { universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { catalogueGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/catalogue';
import { designKey } from '../../../../../../src/makers/cosmos/galaxy/laws/designed';
import { baseGalaxyRecords, milkyWayRecord } from '../../../../../../src/makers/cosmos/galaxy/laws/records';
import { galaxyIn } from '../../../../../../src/session/galaxy/frame';
import { HOME } from '../../../../../../src/universe/address/home';
import { keyOf, openCatalogue } from '../../../../../../src/universe/catalogue';
import { NONE, type Common } from '../../../../../../src/universe/common';
import { TODAY } from '../../../../../../src/universe/time/now';

test('a universe can hold a designed galaxy at one address, seen alike by the page and the laws', async () => {
  const address = keyOf(HOME), how: Common = { ...NONE, systems: { [designKey(address)]: baseGalaxyRecords().indexOf(milkyWayRecord()) } };
  const laws = await catalogueGalaxyLaws({ seed: 1, how }).of({ address, moment: 0n });
  const usual = await catalogueGalaxyLaws({ seed: 1, how: NONE }).of({ address, moment: 0n });
  if (!laws.ok || !usual.ok) throw new Error('Open both galaxies');
  expect(laws.value.record).toEqual({ ...milkyWayRecord(), address });
  expect(usual.value.record.causes).not.toEqual(milkyWayRecord().causes);
  const page = galaxyIn(openCatalogue({ seed: 1 }), universeFrame(), HOME, TODAY, undefined, how);
  if (!page.ok) throw new Error(page.error.message);
  const { arms, pitchDeg, seed, kpcPerUnit } = milkyWayRecord().drawn!;
  expect(page.value.params).toMatchObject({ arms, pitchDeg, seed, kpcPerUnit });
  expect(page.value.frame.id).toBe(address);
});
