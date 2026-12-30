import { expect, it } from 'vitest';
import { failed } from '../../../../../src/core/result';
import interiors from '../../../../../src/makers/cosmos/interiors/plug';
import deepField from '../../../../../src/session/deep-field/plug';
import type { Plug } from '../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../src/session/plug/faces';
import climate from '../../../../../src/session/world-fields/climate/plug';
import minerals from '../../../../../src/session/world-fields/minerals/plug';
import type { StarPlace } from '../../../../../src/universe/address';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import { stateAt } from '../../../../../src/universe/ages/face';
import births from '../../../../../src/universe/births/plug';
import { NONE } from '../../../../../src/universe/common';
import { makeSystem } from '../../../../../src/universe/systems/make';
import type { Spec } from '../../../../../src/universe/systems/record';

const galaxy = '10/273/448/247/0';
const sample = [
  { seed: 23, count: 13 },
  { seed: 44, count: 13 },
  { seed: 50, count: 14 },
];

function testCatalogue(spec: Spec): Plug {
  return {
    id: 'test-ages', name: 'Seeded test catalogue', ticket: 'town-needs',
    gives: { ages: { open: async () => ({ of: async asked => {
      const part = placeParts(asked.address);
      if (!part.ok) return failed({ kind: 'nothing-there', address: asked.address, what: 'a test world address' });
      const aged = stateAt({ spec, body: part.value.body }, asked.moment);
      return aged.ok ? aged : failed({ kind: 'outside-law', law: 'test catalogue ages', says: aged.error.kind });
    } }) } },
  };
}

it('surveys forty generated solid worlds in three seeded systems', async () => {
  const reader = { id: 'reserve-reader', name: 'Reserve reader', ticket: 'town-needs', reads: ['minerals'] } satisfies Plug;
  const missing: string[] = [];
  let counted = 0;
  for (const { seed, count } of sample) {
    const spec = { seed, mass: 1, age: 4.6, metals: 0, stars: 3, planets: 1, wet: 1, crowd: 8 };
    const system = makeSystem(spec), star: StarPlace = [8, 12, 3, 0, seed];
    const solid = system.bodies.filter(body => body.kind !== 'star' && body.make !== 'giant' && body.make !== 'neptune');
    const worlds = [...solid.filter(body => body.make === 'sea'), ...solid.filter(body => body.make !== 'sea')].slice(0, count);
    expect(worlds).toHaveLength(count);
    const take = facesFor([testCatalogue(spec), births, deepField, interiors, climate, minerals, reader], { seed, how: NONE })(reader);
    const giver = await take('minerals');
    if (!giver.ok) expect.fail(giver.error.kind);
    for (const body of worlds) {
      const address = placeKey({ galaxy, star, body: body.id });
      const found = await giver.value.of({ address, moment: 0n });
      counted++;
      if (!found.ok) {
        expect(['part-not-in-yet', 'nothing-there'], JSON.stringify(found.error)).toContain(found.error.kind);
        missing.push(address);
        continue;
      }
      const report = found.value.survey?.({ maxDepthM: 1, minGradeShare: 0 });
      if (!report) expect.fail('Minerals did not publish a reserve survey');
      if (!report.ok) {
        expect(report.error.kind).toBe('part-not-in-yet');
        missing.push(address);
        continue;
      }
      const { regions, landM2, arableEquivalentM2, reachableOreKg } = report.value;
      expect(regions.reduce((sum, region) => sum + region.landM2, 0)).toBe(landM2);
      expect(regions.reduce((sum, region) => sum + region.arableEquivalentM2, 0)).toBe(arableEquivalentM2);
      expect(arableEquivalentM2).toBeGreaterThanOrEqual(0);
      expect(arableEquivalentM2).toBeLessThanOrEqual(landM2);
      for (const [kind, mass] of Object.entries(reachableOreKg)) {
        const regionalMass = regions.flatMap(region => region.ores).filter(ore => ore.kind === kind)
          .reduce((sum, ore) => sum + ore.reachableKg, 0);
        expect(mass).toBe(regionalMass);
      }
    }
  }
  expect(counted).toBe(40);
  expect(missing).toEqual([]);
}, 180_000);
