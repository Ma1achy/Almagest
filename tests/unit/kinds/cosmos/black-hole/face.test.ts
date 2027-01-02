import { expect, it } from 'vitest';
import { heartAddress } from '../../../../../src/kinds/cosmos/black-hole/heart';
import holes from '../../../../../src/kinds/cosmos/black-hole/plug';
import galaxyLaws from '../../../../../src/makers/cosmos/galaxy/laws/plug';
import stars from '../../../../../src/makers/cosmos/galaxy/subsystems/stars/plug';
import ages from '../../../../../src/session/ages/plug';
import { facesFor } from '../../../../../src/session/plug/faces';
import type { Plug } from '../../../../../src/session/plug/contract';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import { momentAtCosmicGyr } from '../../../../../src/universe/ages/cosmic-time';
import { NONE } from '../../../../../src/universe/common';
import { solarMassKg } from '../../../../../src/core/physics/constants';
import { valueOf } from '../../../names/value';

const galaxy = '9/-7/7/-12/1';
const universe = { seed: 1, how: NONE };
const inspect = { id: 'inspect-holes', name: 'Inspect holes', ticket: 'holes', reads: ['hole-records', 'holes', 'ages', 'star-tree'] } satisfies Plug;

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
      address: heartAddress(galaxy), kind: 'nucleus', massKg: blackHole * solarMassKg, eddingtonRatio: eddington,
      light: expect.objectContaining({ massSun: blackHole, eddington, spin: expect.any(Number) }),
    })]);
    return found;
  };

  const now = await read(present);
  expect(await read(past)).not.toEqual(now);
  expect(await read(present)).toEqual(now);
  const answer = await holes.verbs[0]!.answer({ ...universe, ...present, args: [], flags: {}, take });
  expect(valueOf(answer)).toEqual(now);
  const light = valueOf(await take('holes'));
  const child = { ...present, address: heartAddress(galaxy) };
  expect(valueOf(await face.of(child))).toEqual(now);
  expect(valueOf(await light.of(child))).toEqual(valueOf(await light.of(present)));
}, 30000);

it('includes a dark lone remnant from the seeded catalogue and preserves its body address', async () => {
  const take = facesFor([holes, ages, galaxyLaws, stars], universe)(inspect);
  const tree = valueOf(await take('star-tree'));
  const moment = 0n;
  const centre = valueOf(await tree.of({ address: '10/273/448/247/0', moment }));
  const dark = centre.near([0, 0, 0], 50, 1000).find(star => star.lightLsunR === 0 && star.progenitorMassSun);
  expect(dark, 'a dark remnant near the disc centre').toBeDefined();
  const asked = { address: dark!.address, moment };
  const place = valueOf(placeParts(asked.address));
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
