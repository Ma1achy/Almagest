import { expect, it } from 'vitest';
import { valueOf } from '../../../../../names/value';
import galaxy from '../../../../../../../src/makers/cosmos/galaxy/laws/plug';
import { stellarCell } from '../../../../../../../src/makers/cosmos/galaxy/scene/stellar/cell';
import stars from '../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/plug';
import { facesFor } from '../../../../../../../src/session/plug/faces';
import { NONE } from '../../../../../../../src/universe/common';
import { momentFromDeltaGyr } from '../../../../../../../src/universe/time/now';

const universe = { seed: 1, how: NONE };
const take = facesFor([galaxy, stars], universe)(stars);
const address = '10/273/448/247/0', mergerAddress = '10/203/436/210/0', moment = 0n;
const ask = (width: string) => stars.verbs[0]!.answer({
  ...universe, take, moment, address, flags: {}, args: ['cell', address, '4000', '0', '0', width],
});

it('integrates old light over the cell through the seeded galaxy face without opening a star catalogue', async () => {
  const laws = valueOf(await valueOf(await take('galaxy')).of({ address, moment }));
  const cell = valueOf(stellarCell(laws, moment, [4000, 0, 0], 20));
  expect(valueOf(await ask('20'))).toEqual(cell);
  expect(cell.oldLightLsunRPc3).toBeGreaterThan(0);
  expect(cell.oldMassSunPc3).toBeGreaterThan(0);
  expect(cell.oldLightLsunRPc3).toBeLessThanOrEqual(cell.lightLsunRPc3);
  expect(valueOf(await ask('1000'))).not.toEqual(cell);
  expect(await ask('-20')).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});

it('moves old starlight by address and date in a dynamical merger without splats', async () => {
  const later = momentFromDeltaGyr(0.05);
  const laws = valueOf(await valueOf(await take('galaxy')).of({ address: mergerAddress, moment }));
  const atNow = valueOf(stellarCell(laws, moment, [4000, 0, 0], 500));
  const atLater = valueOf(stellarCell(laws, later, [4000, 0, 0], 500));
  expect(atNow.oldLightLsunRPc3).toBeGreaterThan(0);
  expect(atLater.oldLightLsunRPc3).toBeGreaterThan(0);
  expect(Math.abs(atLater.oldLightLsunRPc3 / atNow.oldLightLsunRPc3 - 1)).toBeGreaterThan(0.05);
  expect(Math.abs(atLater.oldMassSunPc3 / atNow.oldMassSunPc3 - 1)).toBeGreaterThan(0.05);
});
