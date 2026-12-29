import { expect, it } from 'vitest';
import minds from '../../../../../src/engine/simulate/minds/plug';
import { UniverseChanges } from '../../../../../src/names/change/updates';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { savingFor } from '../../../../../src/session/saving/registry';
import { NONE } from '../../../../../src/universe/common';

it('reads the seed 12 animal census and accounts for the groups in its home tile', async () => {
  const address = '10/252/234/254/0>14/0/0/0/16>B3';
  const seed = 12;
  const saving = savingFor(new UniverseChanges({ seed }), plugs).plug;
  const take = facesFor(plugs.map(plug => plug.id === saving.id ? saving : plug), { seed, how: NONE })(minds);
  const face = await take('minds');
  if (!face.ok) expect.fail(JSON.stringify(face.error));
  const reading = await face.value.of({ address, moment: 0n });
  if (!reading.ok) expect.fail(JSON.stringify(reading.error));
  const spot = { direction: [0.8660254, 0.5, 0] as [number, number, number], cellM: 40 };
  const numbers = reading.value.numbers?.(spot, 1e6);
  if (!numbers?.ok) expect.fail(JSON.stringify(numbers?.error));
  expect(numbers.value.populations).toHaveLength(11);

  const residents = await reading.value.inventory?.(spot);
  if (!residents?.ok) expect.fail(JSON.stringify(residents?.error));
  const inventory = residents.value;
  const tileNumbers = reading.value.numbers?.(inventory.spot, inventory.areaM2);
  if (!tileNumbers?.ok) expect.fail(JSON.stringify(tileNumbers?.error));
  expect(inventory.groups.reduce((count, group) => count + group.count, 0))
    .toBe(tileNumbers.value.populations.reduce((count, population) => count + population.count, 0));
}, 60_000);
