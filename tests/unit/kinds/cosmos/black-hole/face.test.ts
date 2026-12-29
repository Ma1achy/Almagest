import { expect, it } from 'vitest';
import holes from '../../../../../src/kinds/cosmos/black-hole/plug';
import ages from '../../../../../src/session/ages/plug';
import { facesFor } from '../../../../../src/session/plug/faces';
import type { Plug } from '../../../../../src/session/plug/contract';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { momentAtCosmicGyr } from '../../../../../src/universe/ages/cosmic-time';
import { NONE } from '../../../../../src/universe/common';
import { solarMassKg } from '../../../../../src/core/physics/constants';
import { valueOf } from '../../../names/value';

const galaxy = '9/-7/7/-12/1';
const universe = { seed: 1, how: NONE };
const inspect = { id: 'inspect-holes', name: 'Inspect holes', ticket: 'holes', reads: ['hole-records', 'holes', 'ages'] } satisfies Plug;

it('reads the nucleus mass and feeding from the seeded galaxy at the requested date', async () => {
  const take = facesFor([holes, ages], universe)(inspect);
  const face = valueOf(await take('hole-records'));
  const history = valueOf(await take('ages'));
  const present = { address: galaxy, moment: 0n };
  const past = { ...present, moment: momentAtCosmicGyr(10) };

  const read = async (asked: typeof present) => {
    const { blackHole, eddington } = valueOf(await history.of(asked)).galaxy!.record!.galaxy;
    const found = valueOf(await face.of(asked));
    expect(found.holes).toEqual([expect.objectContaining({
      address: galaxy, kind: 'nucleus', massKg: blackHole * solarMassKg, eddingtonRatio: eddington,
      missing: expect.arrayContaining([{ kind: 'part-not-in-yet', what: 'the history of the jet and lobes' }]),
    })]);
    return found;
  };

  const now = await read(present);
  expect(await read(past)).not.toEqual(now);
  expect(await read(present)).toEqual(now);
  const answer = await holes.verbs[0]!.answer({ ...universe, ...present, args: [], flags: {}, take });
  expect(valueOf(answer)).toEqual(now);
  const light = valueOf(await take('holes'));
  expect(await light.of(present)).toEqual({ ok: false, error: { kind: 'part-not-in-yet', what: 'the spin of the nucleus' } });
});

it('includes a dark lone remnant from the seeded catalogue and preserves its body address', async () => {
  // source: the first dark remnant found in a FarStars ring about the seed-1 disc centre.
  const place = { galaxy: '10/273/448/247/0', star: [15, 1, -1, 0, 4135] } as const;
  const asked = { address: placeKey(place), moment: 0n };
  const take = facesFor([holes, ages], universe)(inspect);
  const history = valueOf(await take('ages'));
  const bodies = valueOf(await history.of(asked)).system!.system.bodies;
  expect(bodies).toHaveLength(1);
  const [body] = bodies;
  expect(body!.gone?.kind).toBe('black hole');
  expect(body!.temperature).toBe(0);
  const from = valueOf(await take('hole-records'));
  const address = placeKey({ ...place, body: body!.id });
  const found = valueOf(await from.of(asked));
  expect(found.holes).toEqual([expect.objectContaining({ address, kind: 'stellar', massKg: body!.mass })]);
  expect(valueOf(await from.of({ ...asked, address })).holes).toEqual(found.holes);
}, 30000);
