import { expect, it } from 'vitest';
import { facesOfCard } from '../../../../src/session/star-systems/births/reader';
import { tellsOnce } from '../../../../src/session/deep-field/globe';
import { NONE } from '../../../../src/universe/common';

it('the card that tells a world to the hands may read its crust and its climate', async () => {
  const take = facesOfCard('surface', { seed: 1, how: NONE });
  for (const face of ['crust', 'climate'] as const) expect((await take(face)).ok, face).toBe(true);
});

const worldOf = (n: number) => ({ universe: { seed: 1, how: NONE }, address: `10/273/448/247/0>0/1/0/0/${n}>A1`, ticks: '0' });

it('opens a world once however many others are asked for while it is under way', async () => {
  const opened: string[] = [], ends: (() => void)[] = [];
  const tell = tellsOnce((_, { address }) => { opened.push(address); return new Promise(done => { ends.push(() => { done(true); }); }); });
  const first = tell(worldOf(0));
  for (let n = 1; n <= 12; n++) void tell(worldOf(n));
  expect(tell(worldOf(0))).toBe(first);
  expect(opened).toHaveLength(13);
  for (const end of ends) end();
  await first;
  expect(opened).toHaveLength(13);
});

it('takes a world for told only when its parts were handed over', async () => {
  let opened = 0, isWhole = false;
  const tell = tellsOnce(async () => { opened++; return isWhole; });
  await tell(worldOf(0));
  isWhole = true;
  await tell(worldOf(0));
  expect(opened).toBe(2);
  expect(tell(worldOf(0))).toBe(undefined);
});

it('opens a world again after its opening broke', async () => {
  let opened = 0;
  const tell = tellsOnce(async () => { if (++opened === 1) throw new Error('no crust'); return true; });
  await tell(worldOf(0))!.catch(() => {});
  await tell(worldOf(0));
  expect(opened).toBe(2);
});
