import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import settlementPlug from '../../../../../src/makers/built/settlements/plug';
import type { PlaceAsked } from '../../../../../src/universe/address/faces';
import { standIns } from '../../../names/stand-in';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { steps } from '../../../../../src/universe/time/clock';

const star = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] });
const body = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' });

it.each([
  { index: 0, args: ['why'], address: body, face: 'peoples' },
  { index: 1, args: ['star'], address: star, face: 'civilisations' },
])('asks $face at the requested clock date', async ({ index, args, address, face }) => {
  const queries: { face: string; asked: PlaceAsked }[] = [];
  const refused = (name: string) => ({
    of: async (asked: PlaceAsked) => {
      queries.push({ face: name, asked });
      return failed({ kind: 'part-not-in-yet', what: 'fixture' });
    },
  });
  const take = standIns({ peoples: refused('peoples'), civilisations: refused('civilisations') });
  const command = settlementPlug.verbs[index]!;
  const ask = { args, flags: { at: '-12.5' }, address, moment: 0n, seed: 101, how: NONE, take };
  expect(await command.answer(ask)).toEqual(failed({ kind: 'part-not-in-yet', what: 'fixture' }));
  expect(queries).toEqual([{ face, asked: { address, moment: steps(-12.5) } }]);
  for (const at of ['NaN', '1e100', ' ']) {
    expect(await command.answer({ ...ask, flags: { at } })).toMatchObject({ ok: false, error: { kind: 'usage' } });
  }
  expect(queries).toHaveLength(1);
});

it('preserves exact historical ticks across the settlement command', async () => {
  const { settlementDate } = await import('../../../../../src/makers/built/settlements/date');
  const ticks = '-377507380844869985003030325';
  expect(settlementDate({ flags: { ticks }, moment: 0n })).toEqual(succeeded(BigInt(ticks)));
  expect(settlementDate({ flags: { at: '1', ticks }, moment: 0n })).toMatchObject({ ok: false });
});
