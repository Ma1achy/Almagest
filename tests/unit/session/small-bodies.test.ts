import { expect, it } from 'vitest';
import { failed } from '../../../src/core/result';
import { places } from '../../../src/universe/systems/orbits/orbit';
import { NONE } from '../../../src/universe/common';
import { makeSystem } from '../../../src/universe/systems/make';
import { steps } from '../../../src/universe/time/clock';
import { parse } from '../../../src/ui/verbs.mjs';
import { verbNamed } from '../../../src/session/plug/register';
import type { VerbAsk } from '../../../src/session/plug/contract';
import { ringPiecesSummary } from '../../../src/makers/cosmos/small-bodies/population';

it('asks for a ring piece by address and finds it at a moving eye with the same clock date', async () => {
  const resolved = verbNamed('belts')!;
  const systems = Array.from({ length: 24 }, (_, i) => makeSystem({ seed: i + 1, mass: 1, age: 4.6, metals: 0.05 }));
  const ringed = systems.flatMap(system => system.bodies.flatMap(body => {
    const summary = ringPiecesSummary(body);
    return summary.ok && summary.value.count > 5000 ? [{ system, body }] : [];
  }));
  const { system, body } = ringed[0]!;
  const moment = steps(3600);
  const request: Omit<VerbAsk, 'args' | 'flags'> = {
    system, moment, address: '10/273/448/247/0>8/12/3/0/17', seed: 1, how: NONE,
    take: async face => failed({ kind: 'not-in-yet', face, asker: 'test' }),
  };
  const one = parse(['belts', '--ring', body.id, '--number', '5000']);
  const given = await resolved.card.answer({ ...request, ...one });
  if (!given.ok) throw Error(given.error.kind);
  const piece = given.value as { posM: [number, number, number]; address: string; index: number };
  expect(piece.index).toBe(5000);
  expect(piece.address).toBe(request.address + '>' + body.id + '>thing ring 5000');
  expect(piece.posM).not.toEqual(places(system, moment).get(body.id));
  const near = parse(['belts', '--ring', body.id, '--eyeM', piece.posM.join(',')]);
  const neighbours = await resolved.card.answer({ ...request, ...near });
  if (!neighbours.ok) throw Error(neighbours.error.kind);
  expect((neighbours.value as { members: readonly unknown[] }).members[0]).toMatchObject({ index: 5000, distanceM: 0, address: piece.address });
});
