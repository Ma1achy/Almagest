import { groundFields } from '../../../../../../src/search/field/world/ground';
import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../../src/core/result';
import { WORLDS } from '../../../../../../src/makers/land/terrain/history/world';
import { formsHere, type Causes } from '../../../../../../src/makers/land/terrain/landforms/causes';
import type { PlaceAsked, Take } from '../../../../../../src/universe/address/faces';
import { standIns } from '../../../../names/stand-in';
import { NONE } from '../../../../../../src/universe/common';
import plug from '../../../../../../src/kinds/land/planet/plug';

const address = '10/273/448/247/0>8/12/3/0/17>A1';
const causes = {
  surface: { land: { seed: 12 }, weathering: WORLDS.earth },
  slope: 0, looseM: 1, crust: { heatWm2: 0.05, crustMyr: 400 }, water: { surfacePresent: false },
  climate: { annualMeanKelvin: 300, annualRainMYr: 0.01, warmestMonthKelvin: 310, coldestMonthKelvin: 290,
    soilWetness: 0, glacierIce: 0, windSpeedMS: 10 },
  material: { minerals: { quartz: 1 }, matter: { coatShare: 1 }, ices: { shares: {} }, rock: 'sandstone', soil: { salinity: 0 } },
} as unknown as Causes;

it('requires the river to cut the height sheet and reports the depth it cut', () => {
  expect(formsHere(causes)).toEqual([]);
  expect(formsHere({ ...causes, slope: 2 })).toEqual([]);
  expect(formsHere({ ...causes, slope: 2, incisionM: 90 })).toMatchObject([
    { id: 'canyon', why: 'River cut 90 m of rock', parts: [{ name: 'river incision', heightChangeM: -90 }] },
  ]);
  expect(formsHere({ ...causes, incisionM: 9, flowM3S: 5,
    water: { ...causes.water, surfacePresent: true, bodyKind: 'lake', depthM: 9 } })).toMatchObject([
    { id: 'river valley', parts: [{ heightChangeM: -9 }] }, { id: 'river', parts: [{ dischargeM3S: 5 }] },
  ]);
});

it('requires impact relief to report craters on an old airless ice shell', () => {
  const cold = { ...causes, surface: { ...causes.surface, weathering: WORLDS.airless! },
    crust: { ...causes.crust, crustMyr: 2000 },
    climate: { ...causes.climate, annualMeanKelvin: 100 },
    material: { ...causes.material, ices: { ...causes.material.ices, shares: {
      waterIce: 1, co2Ice: 0, so2Ice: 0, n2Ice: 0, ch4Ice: 0, coIce: 0, nh3Ice: 0,
    } } } };
  expect(formsHere(cold)).toEqual([]);
});

it('reads the same causes through the plug and verb, and passes on missing climate', async () => {
  const incised = { ...causes, incisionM: 9 };
  let incisionM = 9, hasClimate = true;
  const passage = { kind: 'arch' as const, seed: 82, a: [1010, 24, 0] as const, b: [1010, -24, 0] as const, radiusM: 2 };
  const base: Take = standIns({
    landforms: { of: async (asked: PlaceAsked) => (await plug.gives.landforms.open(take)).of(asked) },
    ground: () => ({ passagesNear: () => succeeded([passage]), at: () => succeeded({ normal: [1, 0, 0], looseM: 1, reliefM: 10, figureRiseM: 0, incisionM }) }),
    minerals: { at: () => succeeded(causes.material) },
    climate: { at: () => succeeded(causes.climate) },
    waters: { at: () => succeeded(causes.water) },
    crust: { surface: { ...causes.surface, radiusM: 1000 }, at: () => succeeded(causes.crust) },
  }, face => ({ kind: 'not-in-yet', face, asker: 'planet' }));
  const take: Take = async name => !hasClimate && name === 'climate'
    ? failed({ kind: 'not-in-yet', face: name, asker: 'planet' }) : base(name);
  const ask = { seed: 12, moment: 0n, address, take, how: NONE, args: [address, '1', '0', '0', '8'], flags: {} };
  const verb = plug.verbs[0]!;
  expect(await verb.answer(ask)).toEqual(succeeded(formsHere(incised)));
  expect(await verb.answer({ ...ask, args: [address] })).toMatchObject({ ok: false, error: { kind: 'usage' } });
  const fine = (z: string) => verb.answer({ ...ask, args: [address, '1', '0', z, '0.5'] });
  expect(await fine('0')).toMatchObject({ ok: true, value: [{ id: 'arch', seed: 82, passage }, ...formsHere(incised)] });
  expect(await fine('0.01')).toEqual(succeeded(formsHere(incised)));
  incisionM = 0;
  expect(await verb.answer(ask)).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet', what: 'landforms on sandstone' } });
  hasClimate = false;
  expect(await verb.answer(ask)).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'climate' } });
});

it('opens dated map samplers and marks only landforms available', () => {
  const landform = groundFields.find(f => f.id === 'ground.landform')!;
  const lift = groundFields.find(f => f.id === 'ground.lift')!;
  expect(landform.from).toBeTypeOf('function');
  expect(landform.state).toBe('used');
  expect(lift.from).toBeTypeOf('function');
  expect(lift.state).toBe('not in yet');
});

it('checks the relief dimensions and reports the signed sum through both the command and map overlay', async () => {
  const part = { name: 'extension', heightChangeM: -30, widthM: 80, ageGyr: 0.5 };
  const forms = [{ id: 'rift valley', seed: 2, share: 1, why: 'The crust extended', parts: [part] },
    { id: 'talus', seed: 3, share: 1, why: 'Rock fell', parts: [{ ...part, name: 'debris', heightChangeM: 8 }] }];
  const take = standIns({
    ground: { radiusM: 1e6, at: () => succeeded({ reliefM: 98, figureRiseM: 0, normal: [1, 0, 0], forms }) },
    landforms: { at: () => succeeded(forms) },
  });
  const ask = { seed: 2, moment: 0n, address, take, how: NONE, args: [address, '1', '0', '0', '2'], flags: { relief: '' } };
  const read = await plug.verbs[0]!.answer(ask);
  expect(read).toMatchObject({ ok: true, value: { heightChangeM: -22, why: ['rift valley -30 m. The crust extended', 'talus 8 m. Rock fell'] } });
  const overlay = (await plug.fields.open()).find(f => f.id === 'ground.relief')!;
  const sampled = await overlay.from!({ address, moment: 0n }, take);
  if (!sampled.ok) expect.fail(sampled.error.kind);
  expect(sampled.value({ point: { dir: [1, 0, 0], groundLevel: 4 }, body: () => ({ radius: 1e6 }) } as Parameters<typeof sampled.value>[0])).toBe(-22);
  expect((await plug.doctor(ask, take)).state).toBe('healthy');
  part.widthM = -1;
  expect(await plug.doctor(ask, take)).toMatchObject({ state: 'fails', says: expect.stringContaining('Supply the signed height') });
});
