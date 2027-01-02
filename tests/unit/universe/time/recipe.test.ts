import { expect, it } from 'vitest';
import { cosmicInstantAt, momentAtCosmicGyr, momentAtEtaMpc } from '../../../../src/universe/ages/cosmic-time';
import { stateAt } from '../../../../src/universe/ages/face';
import { openCatalogue } from '../../../../src/universe/catalogue';
import { COSMIC_KEYS, COSMIC_LAWS, NONE, cosmicSystemKey } from '../../../../src/universe/common';
import { cosmologyIn } from '../../../../src/universe/cosmology';
import { FURTHEST_GYR } from '../../../../src/universe/time/limit';
import { nowAt } from '../../../../src/universe/time/now';
import { valueOf } from '../../names/value';

const how = { ...NONE, systems: { [cosmicSystemKey('hubbleOver100')]: .88, [cosmicSystemKey('matterShare')]: .2 } };

it('uses each recipe for the physical clock and gives the catalogue its physical date', () => {
  const cosmos = cosmologyIn(how), typical = valueOf(cosmicInstantAt(0n));
  const changed = valueOf(cosmicInstantAt(0n, how));
  expect(changed.cosmicGyr).toBe(cosmos.ageGyr(0));
  expect(changed.etaMpc).toBe(cosmos.etaNowMpc);
  expect(changed.scaleFactor).toBe(1);
  expect(changed.cosmicGyr).not.toBe(typical.cosmicGyr);
  const sky = openCatalogue({ seed: 1 }), address = { level: 9, cell: [-7, 7, -12] as [number, number, number], path: [1] };
  const at = (recipe: typeof NONE) => valueOf(sky.recordNow(address, valueOf(nowAt(recipe, 0n, cosmologyIn(recipe))).eta)).galaxy;
  expect(at(how).t).toBeCloseTo(changed.cosmicGyr, 2);
  expect(at(how).stars).not.toBe(at(NONE).stars);
  expect(valueOf(stateAt({ sky, address, how }, 0n)).galaxy?.record?.galaxy).toEqual(at(how));
  expect(valueOf(cosmicInstantAt(0n))).toEqual(typical);
});

it('round trips light through each recipe back into cosmic time', () => {
  for (const recipe of [NONE, how, { ...how, began: 5 }]) {
    const cosmos = cosmologyIn(recipe);
    expect(valueOf(momentAtEtaMpc(cosmos.etaNowMpc, recipe)))
      .toBe(momentAtCosmicGyr(cosmos.ageGyr(0), recipe));
    for (const yearsGyr of [.0004, 2, 45, FURTHEST_GYR]) {
      const etaMpc = cosmos.etaMpc(cosmos.redshiftAtAgeGyr(yearsGyr));
      const seen = valueOf(momentAtEtaMpc(etaMpc, recipe));
      expect(valueOf(cosmicInstantAt(seen, recipe)).cosmicGyr).toBeCloseTo(yearsGyr, 8);
    }
  }
});

it('can evaluate the last clock date even in the fastest-expanding recipe', () => {
  const systems = Object.fromEntries(COSMIC_KEYS.map(key => [cosmicSystemKey(key), key === 'matterShare' ? COSMIC_LAWS[key].least : COSMIC_LAWS[key].most]));
  const cosmos = cosmologyIn({ ...NONE, systems });
  expect(cosmos.ageGyr(cosmos.redshiftAtAgeGyr(FURTHEST_GYR))).toBeCloseTo(FURTHEST_GYR, 8);
});

it('distinguishes the first clock ticks before the cosmology table opens', () => {
  const isotime = momentAtCosmicGyr(0, how);
  expect(cosmicInstantAt(isotime, how)).toMatchObject({ ok: false, error: { kind: 'before-beginning' } });
  const first = valueOf(cosmicInstantAt(isotime + 1n, how));
  const second = valueOf(cosmicInstantAt(isotime + 2n, how));
  expect(second.etaMpc / first.etaMpc).toBeCloseTo(Math.SQRT2, 10);
  expect(second.redshift).toBeLessThan(first.redshift);
  expect(first.redshift).toBeGreaterThan(cosmologyIn(how).earliestRedshift);
  expect(valueOf(momentAtEtaMpc(second.etaMpc, how))).toBe(isotime + 2n);
});
