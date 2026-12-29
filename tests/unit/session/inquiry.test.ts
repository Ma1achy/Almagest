import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../src/core/result';
import { siteFacts } from '../../../src/session/inquiry/facts/site';
import type { Take } from '../../../src/universe/address/faces';
import { placeKey, type PlaceParts } from '../../../src/universe/address/place-key';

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
