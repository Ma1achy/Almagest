import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../src/core/result';
import { siteFacts } from '../../../src/session/inquiry/facts/site';
import type { Take } from '../../../src/universe/address/faces';
import { placeKey, type PlaceParts } from '../../../src/universe/address/place-key';
import { makeSystem } from '../../../src/universe/systems/make';
import { worldCauses } from '../../../src/session/inquiry/facts/ground';
import { valueOf } from '../names/value';

it('explains a ground tile using its measured channel incision and river discharge', async () => {
  const parts: PlaceParts = { galaxy: '10/263/248/270/0', star: [0, 0, 0, 0, 24222], body: 'C5', ground: { face: 0, level: 0, i: 0, j: 0 } };
  const address = placeKey(parts);
  const take = (async (face: string) => face === 'ground'
    ? succeeded({ of: async () => succeeded({ at: () => succeeded({ rockId: 'basalt', heightM: 25, incisionM: 2, flowM3S: 3 }) }) })
    : failed({ kind: 'not-in-yet', face, asker: 'inquiry test' })) as Take;
  const facts = await siteFacts(take, { address, moment: 0n }, parts, 4e6, String);
  expect(facts).toMatchObject({ ok: true, value: { steps: [{ stage: 'ground', numbers: [
    { what: 'Elevation', value: 25, unit: 'm' },
    { what: 'Channel incision', value: 2, unit: 'm' },
    { what: 'River discharge', value: 3, unit: 'm³/s' },
  ] }] } });
});

it('orders the handoffs from the star to life and names missing local readings', async () => {
  const system = makeSystem({ seed: 16, mass: 1, age: 4.6, metals: 0 });
  const body = system.bodies.find(member => member.kind === 'planet')!;
  const parts: PlaceParts = { galaxy: '10/263/248/270/0', star: [0, 0, 0, 0, 24222], body: body.id, ground: { face: 0, level: 0, i: 0, j: 0 } };
  const asked = { address: placeKey(parts), moment: 0n };
  const world = { ...asked, address: placeKey({ ...parts, ground: undefined }) };
  const take = (async (face: string) => {
    if (face === 'ground') return succeeded({ of: async () => succeeded({ at: () => succeeded({ rockId: 'basalt', heightM: 25 }) }) });
    if (face === 'crust') return succeeded({ of: async () => succeeded({ at: () => succeeded({ edge: 'spreading', driftMS: [0, 0, 0], crustMyr: 9, heatWm2: 0.1 }) }) });
    return failed({ kind: 'not-in-yet', face, asker: 'inquiry test' });
  }) as Take;
  const local = valueOf(await siteFacts(take, asked, parts, body.radius, String));
  const chain = [...worldCauses(world, world, system, body, undefined), ...local.forward ?? []];
  expect(chain.map(link => link.stage)).toEqual(['star', 'orbit', 'matter', 'inside', 'plate', 'crust', 'air', 'climate', 'water', 'weathering', 'soil', 'life']);
  expect(chain[4]).toMatchObject({ value: 'spreading', numbers: expect.arrayContaining([{ what: 'Crust age', value: 9, unit: 'Myr' }]) });
  expect(chain[5]).toMatchObject({ value: 'basalt', numbers: [{ what: 'Elevation', value: 25, unit: 'm' }] });
  expect(chain[11]).toMatchObject({ fault: { kind: 'not-in-yet', face: 'life' } });
});
