import { expect, it } from 'vitest';
import { openContact } from '../../../../../src/engine/simulate/solid/face';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import { STILL, visitor } from '../../../../../src/engine/simulate/solid/visitor';
import { facesFor } from '../../../../../src/session/plug/faces';
import { plugs } from '../../../../../src/session/plug/cards';
import { NONE } from '../../../../../src/universe/common';
import { valueOf } from '../../../names/value';

it('reads the surface and takes a stride on the generated dwarf used by the page', async () => {
  const address = '10/273/448/247/0>0/0/0/0/93>Ad3';
  const asked = { address, moment: 0n };
  const take = facesFor(plugs, { seed: 1, how: NONE })({
    id: 'contact-test', name: 'Contact test', ticket: 'contact-test', reads: ['planet', 'things', 'waters', 'changes', 'ground'],
  });
  const { body, gravityMS2 } = valueOf(await atPlace(take, 'planet', asked));
  expect(body.kind).toBe('dwarf');
  const ground = valueOf(await atPlace(take, 'ground', asked));
  const heightM = valueOf(ground.heightAt!({ direction: [0, 0, 1], cellM: 1 }));
  const contact = valueOf(await (await openContact(take)).of(asked));
  const walker = visitor([0, 0, ground.radiusM + heightM + 2], [1, 0, 0]);
  const step = valueOf(contact.step(walker, { ...STILL, ahead: 1 }, gravityMS2));
  expect(step.eye.every(Number.isFinite)).toBe(true);
  expect(step.swims).toBe(false);
});
