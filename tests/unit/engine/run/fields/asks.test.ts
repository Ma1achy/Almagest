import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { asksHere, asksTogether } from '../../../../../src/engine/run/fields/asks';
import type { Plug } from '../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../src/session/plug/faces';
import type { Face, FaceName } from '../../../../../src/universe/address/faces';
import { NONE } from '../../../../../src/universe/common';
import { askedOnPage } from '../../../../../src/ui/agent/subjects/joined.dev';

const rain = 'weather' as FaceName, river = 'waters' as FaceName;
const card = (id: string, more: object) => ({ id, name: id, ticket: 'test', ...more }) as unknown as Plug;
const asked = { address: '10/273/448/247/0>1/2/3/0/1>A1', moment: 0n } as const;
const edge = (asker: string, face: string) => asksHere().find(row => row.asker === asker && row.face === face);

it('counts each question with the system that asked it, down the chain, and keeps refusals apart', async () => {
  const sky = card('sky', { gives: { weather: { open: async () => ({ of: async (a: typeof asked) => a.moment ? failed({ kind: 'part-not-in-yet', what: 'rain' }) : succeeded(3) }) } } });
  const banks = card('banks', { reads: [rain], gives: { waters: { from: [rain], open: async (take: (face: FaceName) => Promise<{ value: Face<unknown> }>) => {
    const { value } = await take(rain);
    return { of: (a: typeof asked) => value.of(a) };
  } } } });
  const drawer = card('drawer', { reads: [river, 'glaciers'] });
  const take = facesFor([sky, banks, drawer], { seed: 1, how: NONE })(drawer);
  const opened = await take(river);
  if (!opened.ok) throw Error('The river did not open');
  const face = opened.value as Face<unknown>;
  expect(edge('drawer', 'waters')).toMatchObject({ asked: 0, answered: 0 });
  await face.of(asked);
  await face.of({ ...asked, moment: 1n });
  expect(edge('drawer', 'waters')).toEqual({ asker: 'drawer', face: 'waters', asked: 2, answered: 1, refused: { 'part-not-in-yet': 1 }, address: asked.address });
  expect(edge('banks', 'weather')).toMatchObject({ asked: 2, answered: 1 });
  expect(edge('sky', 'weather')).toBeUndefined();
  await take('glaciers' as FaceName);
  expect(edge('drawer', 'glaciers')).toMatchObject({ asked: 0, refused: { 'not-in-yet': 1 } });
  expect((await take(river))).toBe(opened);
});

it('adds the lists of the workers and names the faces nobody has asked', () => {
  const row = { asker: 'drawer', face: 'waters', asked: 2, answered: 1, refused: { off: 1 } };
  const sum = asksTogether([[row], [{ ...row, answered: 2 }]]);
  expect(sum).toEqual([{ asker: 'drawer', face: 'waters', asked: 4, answered: 3, refused: { off: 2 } }]);
  const cards = [card('banks', { gives: { waters: {} } }), card('shore', { gives: { coast: {} } })];
  const told = askedOnPage(cards, [{ ...row, face: 'coast' }], sum);
  expect(told.silent).toEqual(['coast']);
  expect(told.summary).toEqual({ asks: 2, facesAnswered: 1, facesSilent: 1 });
});
