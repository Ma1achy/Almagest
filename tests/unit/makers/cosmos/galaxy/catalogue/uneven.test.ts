import { expect, it } from 'vitest';
import { catalogueGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/catalogue';
import { buildGalaxyStructureContext } from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { NONE } from '../../../../../../src/universe/common';
import { valueOf } from '../../../../names/value';

it('hands the unevenness of a catalogue spiral to the structure that is drawn', async () => {
  const { record } = valueOf(await catalogueGalaxyLaws({ seed: 1, how: NONE }).of({ address: '10/273/448/247/0', moment: 0n }));
  expect(record.drawn!.uneven).toBeGreaterThan(0);
  expect(buildGalaxyStructureContext(record.drawn!, true).uneven).toBeTruthy();
  expect(buildGalaxyStructureContext({ ...record.drawn!, uneven: 0 }, true).uneven).toBeFalsy();
});
