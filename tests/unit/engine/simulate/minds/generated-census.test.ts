import { expect, it } from 'vitest';
import { USUAL_UNIVERSE } from '../../../../../src/core/random/universe';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import minds from '../../../../../src/engine/simulate/minds/plug';
import type { MindsSummary } from '../../../../../src/makers/life/biospheres/minds';
import { askBare } from '../../../../../src/ui/agent/serve.dev';
import { parse, wordsOf } from '../../../../../src/ui/verbs.mjs';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { keyOf } from '../../../../../src/universe/catalogue';
import { sessionFor } from '../../../engine/render/frame/session';
import { woodland } from '../../../search/field/woodland';

it('runs the woodland animal census example and accounts for the groups in its home tile', async () => {
  const words = wordsOf(minds.verbs[0]!.example), request = parse(words);
  const home = woodland().address;
  const address = placeKey({ ...home, galaxy: keyOf(home.galaxy!) });
  expect(request.flags.address).toBe(address);
  const session = sessionFor(USUAL_UNIVERSE, defaultCamera());
  const { value: numbers } = await askBare(session, words) as { value: MindsSummary };
  expect(numbers.populations).toHaveLength(16);

  const take = (await session.faces()).take(minds);
  const face = await take('minds');
  if (!face.ok) expect.fail(JSON.stringify(face.error));
  const reading = await face.value.of({ address, moment: 0n });
  if (!reading.ok) expect.fail(JSON.stringify(reading.error));
  const spot = { direction: request.args.slice(1, 4).map(Number) as [number, number, number], cellM: Number(request.args[4]) };

  const residents = await reading.value.inventory?.(spot);
  if (!residents?.ok) expect.fail(JSON.stringify(residents?.error));
  const inventory = residents.value;
  expect(inventory.groups.length).toBeGreaterThan(0);
  const tileNumbers = reading.value.numbers?.(inventory.spot, inventory.areaM2);
  if (!tileNumbers?.ok) expect.fail(JSON.stringify(tileNumbers?.error));
  expect(inventory.groups.reduce((count, group) => count + group.count, 0))
    .toBe(tileNumbers.value.populations.reduce((count, population) => count + population.count, 0));
}, 60_000);
