import { expect, it } from 'vitest';
import { succeeded } from '../../../src/core/result';
import { livingPlanet } from '../../../src/makers/land/planet-sites/living/of-body';
import { openCrowds, TAKEN, type Crowds } from '../../../src/session/life-web/crowds';
import { openLife } from '../../../src/session/life-web/face';
import type { Take } from '../../../src/universe/address/faces';
import { placeKey } from '../../../src/universe/address/place-key';
import { NONE, MOST } from '../../../src/universe/common';
import { makeSystem } from '../../../src/universe/systems/make';

const system = makeSystem({ seed: 1, mass: 1, age: 4.6, metals: 0, stars: 1 });
const sea = system.bodies.find(body => body.make === 'sea')!;
const month = { monthKelvin: 285, annualRainMYr: 0.9, annualRunoffMYr: 0.3, rainMmDay: 2.5, soilWetness: 0.6, sunlightWm2: 200, windSpeedMS: 5 };

function takeFor(body: typeof sea, how = NONE, heightM = 300) {
  const planet = livingPlanet(system, body), records: { field: string; value: string; since: string }[] = [];
  const answers: Record<string, unknown> = {
    changes: { version: 0, records },
    ages: { body, system: { system }, ageGyr: system.spec.age },
    ground: { heatAt: () => succeeded(0.09), heightAt: () => succeeded(heightM) },
    minerals: { profile: { airSea: { gases: planet.gases, pressurePa: planet.pressure, temperatureK: planet.warmth, ageGyr: system.spec.age, sea: {} } }, at: () => succeeded({ soil: { fertility: 0.8 } }) },
    climate: { yearAt: () => succeeded(Array.from({ length: 12 }, () => month)) },
    waters: { at: () => succeeded({ surfacePresent: false }) },
  };
  const take = (async (name: string) => succeeded({
    of: async (asked: { address: string; moment: bigint }) => {
      if (name === 'life') return openLife(take, { how, seed: 11 }).of(asked);
      return succeeded(answers[name]);
    },
  })) as unknown as Take;
  const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: body.id });
  return { take, address, records };
}

async function opened(body: typeof sea, how = NONE): Promise<{ crowds: Crowds; again(): Promise<Crowds>; records: { field: string; value: string; since: string }[] }> {
  const { take, address, records } = takeFor(body, how);
  const open = async () => {
    const found = await openCrowds(take, { how, seed: 11 }).of({ address, moment: 0n });
    if (!found.ok) throw Error(JSON.stringify(found.error));
    return found.value;
  };
  return { crowds: await open(), again: open, records };
}

it('counts crowds on a living world through the faces, and forgets what was taken', async () => {
  const { crowds, again, records } = await opened(sea);
  const spot = { direction: [0.6, 0.64, 0.48] as [number, number, number], cellM: 40 };
  const census = crowds.census(spot);
  if (!census.ok) throw Error(JSON.stringify(census.error));
  expect(census.value.entries.length).toBeGreaterThan(5);
  const cell = crowds.cellAt(spot), crowded = crowds.cell(cell), ones = crowds.ones(cell, 1, 1000);
  if (!crowded.ok || !ones.ok) throw Error('the crowd should answer');
  expect(ones.value.ones.length).toBeGreaterThan(0);
  const one = ones.value.ones[0]!;
  records.push({ field: TAKEN, value: one.id, since: '0' });
  const after = (await again()).ones(cell, 1, 1000);
  expect(after.ok && after.value.ones.find(o => o.id === one.id)?.taken).toBe(true);
});

it('answers for giants and airless worlds, empty without imagined life', async () => {
  const bare = system.bodies.filter(body => body.kind !== 'star' && (['giant', 'neptune'].includes(body.make) || body.air <= 0));
  expect(bare.length).toBeGreaterThan(0);
  for (const body of bare) {
    const { crowds } = await opened(body);
    const census = crowds.census({ direction: [1, 0, 0], cellM: 1e5 });
    expect(census.ok && census.value.entries).toEqual([]);
    expect(census.ok && census.value.why).toContain('imagined');
  }
  expect(MOST.imagined).toBeGreaterThan(NONE.imagined);
});
