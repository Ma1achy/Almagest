import { expect, it } from 'vitest';
import { solveBodyEnvironment } from '../../../../../src/makers/cosmos/magnetism/face';
import stellar from '../../../../../src/kinds/cosmos/star/plug';
import type { Plug } from '../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../src/session/plug/faces';
import { failed } from '../../../../../src/core/result';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { sunSystem } from '../../../../../src/universe/systems/stars/suns';
import { steps, YEAR_S } from '../../../../../src/universe/time/clock';

it('gives the dated stellar activity and names the missing surface samples', async () => {
  const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A' });
  const system = sunSystem({ seed: 23, mass: 1, age: 4.6, metals: 0, compact: 'sun' });
  const source: Plug = { id: 'field-fixture', name: 'Magnetic field', ticket: 'test-field', gives: {
    magnetism: { open: async () => ({
      of: async ({ moment }) => {
        const magnetic = solveBodyEnvironment(system, 'A', moment);
        return magnetic.ok ? magnetic : failed({ kind: 'outside-law', law: 'magnetism', says: magnetic.error.kind });
      },
    }) },
  } };
  const how = { imagined: 0, peoples: 0 };
  const take = facesFor([stellar, source], { seed: 23, how })(stellar);
  const face = await take('stars');
  if (!face.ok) throw Error(face.error.kind);
  const moment = steps(YEAR_S);
  const earlier = await face.value.of({ address, moment: 0n });
  const later = await face.value.of({ address, moment });
  if (!earlier.ok || !later.ok) throw Error('Expected stellar readings');
  expect(later.value.pole).not.toEqual(earlier.value.pole);
  expect(later.value.skin({ direction: [0, 0, 1], cellM: 100 })).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });

  const verb = await stellar.verbs[0]!.answer({ address, moment, seed: 23, args: ['surface'], flags: {}, how, take });
  expect(verb).toMatchObject({ ok: true, value: {
    address, moment, pole: later.value.pole, activity: { spotCoverShare: expect.any(Number) },
    samples: expect.stringMatching(/^Not in yet/),
  } });
});
