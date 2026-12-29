import { expect, it } from 'vitest';
import { valueOf } from '../../names/value';
import { defaultCosmology } from '../../../../src/core/physics/cosmology';
import { HOME } from '../../../../src/universe/address/home';
import { openCatalogue } from '../../../../src/universe/catalogue';
import { LEAST } from '../../../../src/universe/catalogue/hosts';
import { family, momentAt, orbit } from '../../../../src/universe/catalogue/members';
import { FURTHEST_GYR } from '../../../../src/universe/time/limit';

it('ends an unmerged satellite orbit at the end of the galaxy laws', async () => {
  const sky = openCatalogue(), cosmos = defaultCosmology();
  const kin = valueOf(sky.kinAt(HOME));
  const satellites = family(kin.name, kin.path, momentAt(0), LEAST[2]!);
  const member = satellites.find(s => s.slots.length === 1 && s.from!.merges > FURTHEST_GYR);
  expect(member, JSON.stringify(satellites.map(s => [s.slots, s.from?.merges]))).toBeDefined();
  const pair = await sky.pair({ ...HOME, path: [...HOME.path, ...member!.slots] });
  expect(pair?.etaMerge).toBe(Infinity);
  const end = { ...momentAt(cosmos.redshiftAtAgeGyr(FURTHEST_GYR)), t: FURTHEST_GYR };
  expect(pair?.orbit.slice(-3)).toEqual(new Float32Array(orbit(member!.from!, kin.path, end)));
});
