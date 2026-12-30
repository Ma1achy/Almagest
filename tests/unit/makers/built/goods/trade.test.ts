import { expect, it } from 'vitest';
import { tradeGood, type Market, type Road } from '../../../../../src/makers/built/goods/trade';

const markets: readonly Market[] = [
  { address: 'a', price: 1, surplusKg: 100, shortKg: 0 },
  { address: 'b', price: 50, surplusKg: 0, shortKg: 60 },
];
const road: Road = { from: 'a', to: 'b', lengthKm: 30, costPerTonneKm: 0.2, speedMs: 1 };

it('moves no more than is spare or wanted, and counts what spoils on the way', () => {
  const [sent] = tradeGood('bread', markets, [road]);
  expect(sent!.kg - sent!.lostKg).toBeCloseTo(60, 9);
  expect(sent!.kg).toBeLessThanOrEqual(100);
  expect(sent!.lostKg).toBeGreaterThan(0);
});

it('sends nothing that would rot first or that costs more to carry than it fetches', () => {
  expect(tradeGood('fish', markets, [{ ...road, lengthKm: 200 }])).toEqual([]);
  expect(tradeGood('grain', markets.map(m => ({ ...m, price: 1 })), [road])).toEqual([]);
});
