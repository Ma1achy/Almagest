import { expect, it } from 'vitest';
import { allotEnclosures } from '../../../../../src/makers/built/space-works/allotments';
import type { SettlementSupply } from '../../../../../src/makers/built/space-works/gives';
import { placeKey } from '../../../../../src/universe/address/place-key';

const place = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as const };
const system = placeKey(place), firstWorld = placeKey({ ...place, body: 'home' }), secondWorld = placeKey({ ...place, body: 'moon' });
const claim = (thing: string, stockKg: number, settlers: number, powerW: number) => ({
  address: placeKey({ ...place, body: 'moon', thing }), requestedAt: 1n, stockKg, settlers, powerW,
});

it('reserves common stock and each world’s resources once in address order', () => {
  const supplies: readonly SettlementSupply[] = [
    { world: secondWorld, stock: [{ address: placeKey({ ...place, body: 'moon', thing: 'store' }), stockKg: 4 }],
      availableSettlers: 20, availablePowerW: 20,
      claims: [claim('e', 3, 2, 2)] },
    { world: firstWorld, stock: [{ address: placeKey({ ...place, body: 'home', thing: 'store' }), stockKg: 8 }],
      availableSettlers: 5, availablePowerW: 10,
      claims: [claim('d', 2, 2, 2), claim('a', 4, 3, 4), claim('c', 2, 1, 7), claim('b', 2, 3, 2)] },
  ];
  const allotted = allotEnclosures(system, 2n, 8, supplies);
  if (!allotted.ok) throw new Error(allotted.error.kind);
  expect(allotted.value.map(row => row.share)).toEqual([
    { ok: true, value: { stockKg: 4, settlers: 3, powerW: 4 } },
    { ok: false, error: { kind: 'settlers-short', neededPeople: 3, availablePeople: 2 } },
    { ok: false, error: { kind: 'power-short', neededW: 7, availableW: 6 } },
    { ok: true, value: { stockKg: 2, settlers: 2, powerW: 2 } },
    { ok: false, error: { kind: 'stock-short', neededKg: 3, availableKg: 2 } },
  ]);
  expect(allotEnclosures(system, 2n, 8, [...supplies].reverse().map(supply => ({ ...supply, claims: [...supply.claims].reverse() })))).toEqual(allotted);
});

it('rejects an enclosure address claimed twice even across two donors', () => {
  const claims = [claim('same', 1, 1, 1)];
  const supply = { stock: [], availableSettlers: 2, availablePowerW: 2, claims };
  expect(allotEnclosures(system, 2n, 2, [{ ...supply, world: firstWorld }, { ...supply, world: secondWorld }]))
    .toMatchObject({ ok: false, error: { kind: 'outside-law', law: 'enclosure allotment' } });
});

it('refuses duplicate stock batches and checks actual supply as well as the system-wide material limit', () => {
  const stock = [{ address: placeKey({ ...place, body: 'home', thing: 'stock' }), stockKg: 1 }];
  const supply = { world: firstWorld, stock, availableSettlers: 2, availablePowerW: 2, claims: [claim('new', 2, 1, 1)] };
  expect(allotEnclosures(system, 2n, 10, [supply])).toMatchObject({
    ok: true, value: [{ share: { ok: false, error: { kind: 'stock-short', neededKg: 2, availableKg: 1 } } }],
  });
  expect(allotEnclosures(system, 2n, 10, [supply, { ...supply, world: secondWorld, claims: [] }]))
    .toMatchObject({ ok: false, error: { kind: 'outside-law', says: 'Give each stock batch one address and one sponsor.' } });
});
