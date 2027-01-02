import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import { FieldSource, fieldSite } from '../../../../src/search/field/site';
import { infrastructureFields } from '../../../../src/search/field/world/networks';
import { NONE } from '../../../../src/universe/common';
import type { AnswerFault, PlaceAsked } from '../../../../src/universe/address/faces';
import { standIns } from '../../names/stand-in';

const address = '10/273/448/247/0>8/12/3/0/17>A1';

it('reuses one reading for samples at the same date and reopens for another date on the same body', async () => {
  const source = new FieldSource(1, { ...NONE, peoples: 1 });
  const of = vi.fn(async ({ moment }: PlaceAsked) => succeeded({
    infrastructure: () => succeeded({ system: { deadRelaysStillTurning: Number(moment) } }),
  }));
  const take = standIns({ networks: { of } });
  const field = infrastructureFields.find(field => field.id === 'system.infraDeadRelays')!;
  const first = await field.from!({ address, moment: 1n }, take);
  const second = await field.from!({ address, moment: 2n }, take);
  if (!first.ok || !second.ok) throw new Error('Expected both dated samplers to open');
  const host = (moment: bigint) => source.host({ ticks: String(moment), body: 'A1' });
  expect(first.value(fieldSite(host(1n), {}))).toBe(1);
  expect(first.value(fieldSite(host(1n), { dir: [1, 0, 0] }))).toBe(1);
  expect(second.value(fieldSite(host(2n), {}))).toBe(2);
  expect(of).toHaveBeenCalledTimes(2);
});

it('passes the refusal from the networks face through the field', async () => {
  const fault = { kind: 'part-not-in-yet', what: 'dated settlement plans' } satisfies AnswerFault;
  const place = { address: '10/273/448/247/0>8/12/3/0/17>A1', moment: 41n };
  const of = vi.fn(async () => failed(fault));
  const host = { take: standIns({ networks: { of } }) };
  vi.spyOn(host, 'take');
  const { take } = host;
  const field = infrastructureFields.find(field => field.id === 'planet.infraPowerW');
  expect(field?.faces).toEqual(['networks']);
  expect(await field?.from?.(place, take)).toEqual(failed(fault));
  expect(take).toHaveBeenCalledWith('networks');
  expect(of).toHaveBeenCalledWith(place);
});
