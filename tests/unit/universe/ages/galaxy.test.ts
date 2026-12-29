import { expect, it } from 'vitest';
import { defaultCosmology } from '../../../../src/core/physics/cosmology';
import { momentAtCosmicGyr } from '../../../../src/universe/ages/cosmic-time';
import { stateAt } from '../../../../src/universe/ages/face';
import { kinOf } from '../../../../src/universe/ages/galaxy';
import { openCatalogue } from '../../../../src/universe/catalogue';
import { arrivals } from '../../../../src/universe/census/galaxy';
import { pathOf } from '../../../../src/universe/census/population';
import { NONE } from '../../../../src/universe/common';
import type { Address } from '../../../../src/universe/interface';
import { FURTHEST_GYR } from '../../../../src/universe/time/limit';
import { valueOf } from '../../names/value';

const cosmos = defaultCosmology();
const sky = openCatalogue({ seed: 1 });
const host: Address = { level: 9, cell: [-7, 7, -12], path: [1] };
const todayGyr = cosmos.ageGyr(0);
const coolingMassSuns = 1e8;

it('dates a late-crossing halo and only opens its record after birth', () => {
  const address = { ...host, path: [...host.path, 22315019] };
  const halo = valueOf(kinOf(sky, address)).path;
  const at = (gyr: number) => valueOf(stateAt({ sky, address }, momentAtCosmicGyr(gyr)));
  const before = at(todayGyr + .01);
  expect(before).toMatchObject({ phase: 'not yet', galaxy: { record: null } });
  const bornGyr = before.galaxy!.bornGyr!;
  expect(bornGyr).toBeGreaterThan(todayGyr + .01);
  expect(halo.mass(cosmos.redshiftAtAgeGyr(bornGyr - .01))).toBeLessThan(coolingMassSuns);
  expect(halo.mass(cosmos.redshiftAtAgeGyr(bornGyr + .01))).toBeGreaterThan(coolingMassSuns);
  const after = at(bornGyr + .01);
  expect(after.galaxy?.record?.address).toEqual(address);
  expect(after.born).toBe(before.born);
  expect(at(todayGyr + .01)).toEqual(before);
});

it('leaves out the birth date when a halo never reaches the cooling mass', () => {
  const { name, path } = valueOf(sky.kinAt(host));
  const futureZ = cosmos.redshiftAtAgeGyr(FURTHEST_GYR);
  const member = arrivals(name, path, todayGyr, { bins: 15 }).find(member =>
    member.merges > FURTHEST_GYR && pathOf(member.name, member.halo, member.z).mass(futureZ) < coolingMassSuns,
  );
  expect(member).toBeDefined();
  const address = { ...host, path: [...host.path, member!.slot] };
  const state = valueOf(stateAt({ sky, address, how: { ...NONE, began: FURTHEST_GYR } }, 0n));
  expect(state).toMatchObject({ phase: 'not yet', born: null, ageGyr: null, galaxy: { bornGyr: null, record: null } });
  expect(state.changes.map(change => change.what)).toEqual(['end of the laws']);
});
