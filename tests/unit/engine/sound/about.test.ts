import { expect, it } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { aboutVerb } from '../../../../src/engine/sound/about-verb';
import type { Take } from '../../../../src/universe/address/faces';
import type { Walker } from '../../../../src/engine/sound/around/here';
import { address, around } from './scape';
import { sure } from './ask';

const take = (async () => succeeded({ of: async () => succeeded({
  around: async (walker: Walker) => succeeded(around({ windMps: 5, cover: { share: 0.8, heightM: 20 } }, walker)),
}) })) as unknown as Take;

it('tells what a walker hears at a latitude and longitude, loudest first, with why', async () => {
  const told = sure(await aboutVerb({ args: ['about', '90', '0', '1.3'], address, take, moment: 0n })) as { heard: { levelDb: number; why: string }[]; enclosed: boolean };
  expect(told.enclosed).toBe(false);
  expect(told.heard.some(row => row.why.includes('wind'))).toBe(true);
  expect(told.heard.map(row => row.levelDb)).toEqual([...told.heard.map(row => row.levelDb)].sort((a, b) => b - a));
});

it('refuses a latitude past the pole and a call without a world', async () => {
  expect(await aboutVerb({ args: ['about', '91', '0'], address, take, moment: 0n })).toMatchObject({ ok: false, error: { kind: 'usage' } });
  expect(await aboutVerb({ args: ['about', '0', '0'], address: null, take, moment: 0n })).toMatchObject({ ok: false, error: { kind: 'usage' } });
});
