import { expect, it } from 'vitest';
import { berthOf } from '../../../../../src/makers/built/towns/buildings/boat/berth';
import type { Body, Mass } from '../../../../../src/makers/built/towns/buildings/boat/float';
import buildings from '../../../../../src/makers/built/towns/buildings/plug';
import { succeeded } from '../../../../../src/core/result';
import type { PlaceAsked } from '../../../../../src/universe/address/faces';
import { standIns } from '../../../names/stand-in';
import { NONE } from '../../../../../src/universe/common';

const hull: Body = { stations: [-1, 1].map(x => ({ x, p: [[-1, 0], [1, 0], [1, 1], [-1, 1]] })) };
const cargo: Mass[] = [{ m: 400, at: [0, 0, 0.1], name: 'loaded hull' }];
const water = { surfacePresent: true, liquid: 'water' as const, depthM: 3, column: { densityKgM3: 1000 }, iceCoverShare: 0 };
const address = '10/273/448/247/0>8/12/3/0/17>AC2';

it('floats the same load deeper in a lighter liquid and refuses a shallow berth', () => {
  const sea = berthOf(hull, cargo, water, 9, address);
  const lighter = { ...water, column: { densityKgM3: 500 } };
  const inlet = berthOf(hull, cargo, lighter, 9, address);
  expect(sea.ok && sea.value.draughtM).toBeCloseTo(0.1);
  expect(inlet.ok && inlet.value.draughtM).toBeCloseTo(0.2);
  expect(berthOf(hull, cargo, { ...lighter, depthM: 0.15 }, 9, address))
    .toMatchObject({ ok: false, error: { kind: 'outside-law', law: 'berth depth' } });
});

it('takes berth depth and density from the addressed waters at the visit date', async () => {
  const asked: { face: string; address: string; moment: bigint }[] = [];
  const take = standIns({
    waters: (place: PlaceAsked) => {
      asked.push({ face: 'waters', ...place });
      return { at: () => succeeded(water) };
    },
    peoples: (place: PlaceAsked) => {
      asked.push({ face: 'peoples', ...place });
      return { people: { causes: { gravityMs2: 3 } } };
    },
  });
  const verb = buildings.verbs.find(card => card.name === 'boat-berth')!;
  const moment = 17n;
  const reply = await verb.answer({ address, moment, seed: 101, how: NONE, args: ['rowing', '1', '0', '0', '2', '75'], flags: { centre: '0,0,0.3' }, take });
  expect(reply).toMatchObject({ ok: true, value: { liquidDensityKgM3: 1000, gravityMS2: 3, depthM: 3 } });
  expect(asked).toEqual([{ face: 'waters', address, moment }, { face: 'peoples', address, moment }]);
});

import { BOATS } from '../../../../../src/makers/built/towns/buildings/boat/boats';
import { aboard } from '../../../../../src/makers/built/towns/buildings/boat/loads';

it('fits a house to an existing barge and accounts for its weight in the berth', () => {
  const barge = BOATS.barge!(101, 0);
  const parts = barge.fittings();
  const home = aboard('shell', 'house', 1000, [0, 0, 2]);
  const before = berthOf(barge.body, parts, water, 9, address);
  const after = berthOf(barge.body, [...parts, home], water, 9, address);
  if (!before.ok || !after.ok) throw new Error('barge did not float');
  expect(before.value.parts[0]).toMatchObject({ role: 'hull', materialId: 'steel' });
  expect(after.value.loadedKg).toBeCloseTo(before.value.loadedKg + home.massKg);
  expect(after.value.draughtM).toBeGreaterThan(before.value.draughtM);
  expect(after.value.metacentricHeightM).toBeLessThan(before.value.metacentricHeightM);
});
