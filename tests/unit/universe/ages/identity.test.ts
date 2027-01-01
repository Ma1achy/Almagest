import { expect, it, vi } from 'vitest';
import * as distanceService from '../../../../src/search/distance/service';
import { catalogueAges } from '../../../../src/session/ages/catalogue';
import { NONE } from '../../../../src/universe/common';
import { elapsedGyr, momentFromDeltaGyr } from '../../../../src/universe/time/now';
import { valueOf } from '../../names/value';

// source: in Node, the census of this lenticular of 1e10 solar masses takes 3.4 s of processor, that of a spiral of 4e10 beside it 11.6
const SMALL_GALAXY = '10/-14/-16/22/0';

it('keeps a faint member and its world through earlier epochs and names the time before birth', async () => {
  const spy = vi.spyOn(distanceService, 'readStar');
  const face = catalogueAges({ seed: 14, how: { ...NONE, peoples: 1 } });
  const address = SMALL_GALAXY + '>1/-64/-63/-64/16388>A1';
  const moment = -377507380844869985003030325n;
  const reading = await face.of({ address, moment });
  if (!reading.ok) expect.fail(JSON.stringify(reading.error));
  const past = reading.value;
  const now = valueOf(await face.of({ address, moment: 0n }));
  expect(past.body?.id).toBe('A1');
  expect(past.born).toBe(now.born);
  expect(past.catalogue?.address).toBe(now.catalogue?.address);
  expect(past.catalogue?.ironDex).toBe(now.catalogue?.ironDex);
  expect(past.catalogue?.ageGyr).toBeCloseTo(now.catalogue!.ageGyr + elapsedGyr(moment), 8);
  const before = valueOf(await face.of({ address, moment: now.born! - momentFromDeltaGyr(0.01) }));
  expect(before.phase).toBe('not yet');
  expect(before.catalogue).toBeUndefined();
  expect(valueOf(await face.of({ address, moment })).catalogue).toEqual(past.catalogue);
  expect(spy).toHaveBeenCalledTimes(1);
  spy.mockRestore();
});

it('keeps an absent rank absent in the reference census and at an earlier date', async () => {
  const face = catalogueAges({ seed: 14, how: { ...NONE, peoples: 1 } });
  const address = SMALL_GALAXY + '>1/-64/-63/-64/16400';
  for (const moment of [0n, -468747633808514502903398400n]) {
    expect(await face.of({ address, moment })).toEqual({ ok: false, error: { kind: 'nothing-there', address, what: 'star' } });
  }
});
