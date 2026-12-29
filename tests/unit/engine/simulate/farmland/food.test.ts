import { expect, it } from 'vitest';
import { countFarmFood } from '../../../../../src/engine/simulate/farmland/food';
import type { FarmFoodEvent, FarmFoodLog } from '../../../../../src/makers/built/farmland/gives';

const fields = new Map([['plot', 1600]]);
const cut: FarmFoodEvent = { kind: 'harvest', id: 'cut', moment: 10n, massG: 100n, field: 'plot', speciesId: 'cultivar' };
const meals: FarmFoodEvent = { kind: 'ration', id: 'meals', moment: 10n, massG: 60n };

it('counts each gram of a closed harvest once, in meals or in store', () => {
  const log: FarmFoodLog = { from: 0n, openingG: 0n, capacityG: 100n, events: [meals, cut] };
  const reading = countFarmFood(log, 10n, fields);
  expect(reading).toMatchObject({ ok: true, value: { grownG: 100n, eatenG: 60n, storedG: 40n,
    harvests: [{ field: 'plot', planAreaM2: 1600, speciesId: 'cultivar', grownG: 100n }],
  } });
  if (reading.ok) expect(reading.value.grownG).toBe(reading.value.eatenG + reading.value.storedG);
  expect(countFarmFood({ ...log, events: [...log.events].reverse() }, 10n, fields)).toEqual(reading);
});

it('records an unmet ration before harvest and accounts for shipments, spoilage and overflow on the date they occur', () => {
  const log: FarmFoodLog = { from: 0n, openingG: 0n, capacityG: 25n, events: [
    cut, { kind: 'loss', id: 'mould', moment: 10n, massG: 5n },
    { kind: 'departure', id: 'barge', moment: 10n, massG: 50n },
    { ...meals, moment: 5n },
  ] };
  const reading = countFarmFood(log, 10n, fields);
  expect(reading).toMatchObject({ ok: true, value: {
    grownG: 100n, eatenG: 0n, storedG: 25n, shippedG: 50n, lostG: 5n, overflowG: 20n, unmetG: 60n,
  } });
  if (reading.ok) {
    const { openingG, grownG, broughtG, eatenG, storedG, shippedG, lostG, overflowG } = reading.value;
    expect(openingG + grownG + broughtG).toBe(eatenG + storedG + shippedG + lostG + overflowG);
  }
});

it('rejects counting a harvest twice, claiming another region’s field or shipping food before it is in store', () => {
  const log = { from: 0n, openingG: 0n, capacityG: 25n };
  const shipment: FarmFoodEvent = { kind: 'departure', id: 'barge', moment: 5n, massG: 50n };
  expect(countFarmFood({ ...log, events: [cut, cut] }, 10n, fields)).toMatchObject({ ok: false, error: { law: 'farm food event' } });
  expect(countFarmFood({ ...log, events: [cut] }, 10n, new Map())).toMatchObject({ ok: false, error: { law: 'farm harvest' } });
  expect(countFarmFood({ ...log, events: [cut, shipment] }, 10n, fields)).toMatchObject({ ok: false, error: { law: 'farm food stores' } });
});
