import { expect, it } from 'vitest';
import { changesFace } from '../../../../src/names/change/face';
import { UniverseChanges } from '../../../../src/names/change/updates';
import ages from '../../../../src/session/ages/plug';
import { facesFor } from '../../../../src/session/plug/faces';
import type { Plug } from '../../../../src/session/plug/contract';
import { catalogueAddress } from '../../../../src/universe/catalogue/address';
import history from '../../../../src/universe/ages/plug';
import { NONE } from '../../../../src/universe/common';
import { YEAR_STEPS } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

it('dates a saved edit and forwards its moved address through history', async () => {
  const address = '9/-7/7/-12/1', galaxy = valueOf(catalogueAddress(address));
  const store = new UniverseChanges({ seed: 1 });
  store.clock = () => YEAR_STEPS;
  const changes = { id: 'change-test', name: 'Changes', ticket: 'changes', gives: { changes: { open: async () => changesFace(store) } } } satisfies Plug;
  const take = facesFor([ages, history, changes], { seed: 1, how: NONE })(history);
  const face = valueOf(await take('history')), moved: string[] = [];
  const stop = face.moved?.(addresses => moved.push(...addresses));
  const ask = { address, moment: YEAR_STEPS };
  expect(valueOf(await face.of(ask)).between(YEAR_STEPS, YEAR_STEPS + 1n)).toEqual([]);
  store.set({ galaxy }, 'name', 'Evening');
  expect(moved).toEqual([address]);
  const edited = valueOf(await face.of(ask));
  expect(edited.between(0n, YEAR_STEPS)).toEqual([]);
  expect(edited.between(YEAR_STEPS, YEAR_STEPS + 1n)).toEqual([
    { moment: YEAR_STEPS, what: 'Setting changed', why: 'A saved change set name to Evening' },
  ]);
  stop?.();
});
