import { expect, it } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import type { Face, Take } from '../../../../src/universe/address/faces';
import { placeKey } from '../../../../src/universe/address/place-key';
import type { AgeState } from '../../../../src/universe/ages/face';
import { NONE } from '../../../../src/universe/common';
import { makeSystem } from '../../../../src/universe/systems/make';
import { birthMomentOf, drifterCellOf, driftersInCellNeighborhood, momentAtAgeMyr } from '../../../../src/universe/births/face';
import { HOME } from '../../../../src/universe/address/home';
import { facesFor } from '../../../../src/session/plug/faces';
import { plugs } from '../../../../src/session/plug/cards';
import type { Plug } from '../../../../src/session/plug/contract';
import { systemFields } from '../../../../src/search/field/space/system';

const observer: Plug = { id: 'test', name: 'Test', ticket: 'test', reads: ['births', 'small-bodies'] };
const at = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as const };
const address = placeKey(at);
const system = makeSystem({ seed: 1, age: 4.6, mass: 1, metals: 0 });
const born = birthMomentOf(system.spec.age);

async function faceValue<F extends 'births' | 'small-bodies'>(take: Take, face: F) {
  const read = await take(face);
  if (!read.ok) throw Error(read.error.kind);
  return read.value;
}

it('registers both faces and reports the missing age giver by name', async () => {
  const take = facesFor(plugs.filter(plug => !plug.gives?.ages), { seed: 1, how: NONE })(observer);
  for (const name of observer.reads!) {
    if (name !== 'births' && name !== 'small-bodies') continue;
    const face = await faceValue(take, name);
    expect(await face.of({ address, moment: 0n })).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'ages' } });
  }
});

it('opens an occupied wanderer cell by its universe address with no star', async () => {
  const take = facesFor(plugs.filter(plug => !plug.gives?.ages), { seed: 1, how: NONE })(observer);
  const births = await faceValue(take, 'births');
  const cell = drifterCellOf(at.star);
  const drifter = driftersInCellNeighborhood(1, HOME, cell, 16)[0]!;
  const own = placeKey({ ...at, star: drifter.cell });
  const answer = await births.of({ address: own, moment: 0n });
  expect(answer.ok && answer.value.address).toBe(own);
  expect(answer.ok && answer.value.system.bodies[0]).toEqual(drifter.primary);
  expect(answer.ok && answer.value.system.bodies.some(body => body.kind === 'star')).toBe(false);
  expect(await births.of({ address: own, moment: momentAtAgeMyr(birthMomentOf(drifter.ageGyr), -1) }))
    .toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
});

it('uses the place and date of the age answer and gives the seeded disc and anchored debris addresses', async () => {
  const asked: string[] = [];
  let notify: ((moved: readonly string[]) => void) | undefined;
  let listeningReady!: () => void;
  const listening = new Promise<void>(resolve => { listeningReady = resolve; });
  const ages: Face<AgeState> = {
    async of(query) {
      asked.push(query.address);
      return succeeded({
        phase: 'living', stage: 'living', ageGyr: system.spec.age, born, changes: [],
        system: { ageGyr: system.spec.age, moment: query.moment, system, tracks: new Map(), water: { innerAu: 0, outerAu: 0 }, gone: new Map() },
      });
    },
    moved(hear) { notify = hear; listeningReady(); return () => { notify = undefined; }; },
  };
  const giver: Plug = { id: 'test-ages', name: 'Test ages', ticket: 'test', gives: { ages: { open: async () => ages } } };
  const take = facesFor([...plugs.filter(plug => !plug.gives?.ages), giver], { seed: 1, how: NONE })(observer);
  const births = await faceValue(take, 'births'), small = await faceValue(take, 'small-bodies');
  const disc = await births.of({ address, moment: momentAtAgeMyr(born, 1) });
  expect(disc.ok && disc.value.discs.some(host => host.alive)).toBe(true);
  const settled = await births.of({ address, moment: 0n });
  expect(settled.ok && settled.value.stage).toBe('finished');
  const field = systemFields.find(field => field.id === 'system.birthStage')!;
  const sampled = await field.from!({ address, moment: 0n }, take);
  expect(sampled.ok && sampled.value({} as never)).toBe('finished');
  const answer = await small.of({ address, moment: 0n });
  if (!answer.ok) throw Error(answer.error.kind);
  const belt = answer.value.belts[0]!.beltId;
  const piece = answer.value.member(belt, 5000);
  expect(piece.ok && piece.value.address).toBe(placeKey({ ...at, body: belt, thing: '5000' }));
  expect(answer.value.member(belt, -1)).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
  expect(asked).toEqual([address, address, address, address]);

  const messages: (readonly string[])[] = [];
  const stop = small.moved!(changed => messages.push(changed));
  await listening;
  const changed = [placeKey({ ...at, body: belt })];
  notify?.(changed);
  expect(messages[0]).toBe(changed);
  stop();
});
