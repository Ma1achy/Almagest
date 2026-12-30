import { texelM } from '../../../../src/core/math/geometry/cube';
import { stuffRow } from '../../../../src/core/physics/matter/substances/face';
import { MINERALS } from '../../../../src/makers/land/minerals/catalogue';
import { substanceId } from '../../../../src/session/substances/ground';
import { expect, it, vi } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { NONE, type MaterialRow } from '../../../../src/core/physics/matter/types';
import { substance } from '../../../../src/core/physics/matter/substances';
import { packMaterial } from '../../../../src/engine/render/matter/row';
import { FAMILIES } from '../../../../src/engine/simulate/matter/families';
import type { Plug } from '../../../../src/session/plug/contract';
import { facesFor } from '../../../../src/session/plug/faces';
import substances from '../../../../src/session/substances/plug';
import { commonIn } from '../../../../src/universe/common';
import type { PlaceAsked, Spot } from '../../../../src/universe/address/faces';
import { sure } from '../../engine/sound/ask';

const address = '10/273/448/247/0>8/12/3/0/17>A1>ground 3/9/14/501';
const asked = { address, moment: 19n };
const spot: Spot = { direction: [1, 0, 0], cellM: 1 };
const universe = { seed: 7, how: commonIn({}) };

function fixture() {
  let moved!: (places: readonly string[]) => void;
  const minerals = vi.fn(() => succeeded({
    minerals: { quartz: .75, albite: .25 }, why: 'beds', formation: { stratum: 'sediment', weathering: .4 },
    matter: { roughness: .35, grainM: .002, coat: 'moss coat', coatShare: .6 },
  }));
  const water = { surfacePresent: false, iceCoverShare: 0, iceThicknessM: 0 };
  const cover = { share: 0 };
  const climate = vi.fn(async (place: PlaceAsked) => succeeded({ at: () => succeeded({
    kelvin: 250, rainMmDay: 3, soilWetness: .2, snowCover: 0, moment: place.moment,
  }) }));
  const providers = { id: 'sample', name: 'Sample', ticket: 'sample', gives: {
    minerals: { open: async () => ({ of: async () => succeeded({ at: minerals }) }) },
    climate: { open: async () => ({ of: climate }) },
    waters: { open: async () => ({ of: async () => succeeded({ at: () => succeeded(water) }), moved: (hear: typeof moved) => { moved = hear; return () => {}; } }) },
    life: { open: async () => ({ of: async () => succeeded({ web: () => succeeded({ cover, place: { dry: { gravityMS2: 9.8 } } }) }) }) },
  } } as unknown as Plug;
  const take = facesFor([substances, providers], universe)(substances);
  return { take, minerals, climate, cover, water, change: () => moved([address]) };
}

it('opens all four sources at the same date, passes the footprint and only deposits observed matter', async () => {
  const sample = fixture();
  const face = sure(await sample.take('substances'));
  const hear = vi.fn(), stop = face.moved!(hear);
  const here = sure(await face.of(asked));
  const bare = sure(here.at(spot));
  expect(sample.climate).toHaveBeenCalledWith(asked);
  expect(sample.minerals).toHaveBeenCalledWith(spot);
  expect(bare.recipe).toMatchObject({ film: NONE, sub: [substance('quartz'), substance('albite'), NONE, NONE], share: [.75, .25, 0, 0] });
  expect(FAMILIES[bare.recipe.family]!.id).toBe('layered');
  expect(bare).toMatchObject({ age: .4, wet: .2, why: 'beds', kelvin: 250 });
  sample.cover.share = .3;
  sample.change();
  expect(hear).toHaveBeenCalledWith([address]);
  expect(sure(sure(await face.of(asked)).at(spot)).recipe).toMatchObject({ film: substance('moss coat'), answers: { life: .3 } });
  sample.water.iceThicknessM = 1.25;
  sample.water.iceCoverShare = 1;
  const frozen = sure(sure(await face.of(asked)).at(spot));
  expect(FAMILIES[frozen.recipe.family]!.id).toBe('ice');
  expect(frozen.recipe.own[7]).toBe(1.25);
  expect(frozen.sound.youngPa).not.toBe(bare.sound.youngPa);
  stop();
});

it('returns all 48 seeded cells and reports a missing provider instead of skipping a panel', async () => {
  const request = { ...universe, ...asked, flags: {}, args: ['sheet', 'endless'] };
  const answer = substances.verbs[0]!.answer;
  const take = facesFor([substances], universe)(substances);
  expect(await answer({ ...request, take })).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'minerals' } });
  const sample = fixture();
  const sheet = sure<unknown>(await answer({ ...request, take: sample.take })) as { panels: { row: MaterialRow }[] };
  expect(sheet.panels).toHaveLength(48);
  expect(new Set(sheet.panels.map(p => packMaterial(p.row).join())).size).toBe(48);
  const face = sure(await sample.take('substances'));
  for (const [i, [query]] of sample.climate.mock.calls.slice().reverse().entries()) {
    const here = sure(await face.of(query));
    expect(sure(here.at(spot)).recipe).toEqual(sheet.panels[47 - i]!.row);
  }
});

it('keeps the rock in place as weather changes and reports actual cell sizes and missing sources on the map', async () => {
  const sample = fixture();
  const face = sure(await sample.take('substances'));
  const before = sure(sure(await face.of(asked)).at(spot));
  sample.climate.mockImplementation(async place => succeeded({ at: () => succeeded({
    kelvin: 304, rainMmDay: 0, soilWetness: .1, snowCover: 0, moment: place.moment,
  }) }));
  const after = sure(sure(await face.of({ ...asked, moment: 20n })).at(spot));
  expect(after.recipe).toEqual(before.recipe);
  expect(after.wet).toBe(.1);
  const [field] = await substances.fields.open();
  const read = sure(await field!.from!(asked, sample.take));
  const site = { body: () => ({ radius: 2400 }), point: { dir: spot.direction, groundLevel: 8 } } as unknown as Parameters<typeof read>[0];
  expect(read(site)).toBe(after.recipe.reliefM);
  const spacing = (await substances.fields.open()).find(f => f.id === 'ground.materialSpacing')!;
  expect(sure(await spacing.from!(asked, sample.take))(site)).toBe(after.recipe.layers!.pieces.spacingM);
  const grain = (await substances.fields.open()).find(f => f.id === 'ground.materialGrain')!;
  expect(grain.unit).toBe('m');
  expect(sure(await grain.from!(asked, sample.take))(site)).toBe(.002);
  expect(sample.minerals).toHaveBeenLastCalledWith({ direction: spot.direction, cellM: texelM(2400, 8) });
  const missing = facesFor([substances], universe)(substances);
  expect(sure(await field!.from!(asked, missing))(site)).toBe('minerals not in yet');
});

it('maps every mineral ID including halite and the volatile ices to a substance', () => {
  for (const id of Object.keys(MINERALS)) expect(stuffRow(substanceId(id)), id).toBeDefined();
});

it('explains the material target and shows how much light ice takes per metre', async () => {
  const request = { ...universe, ...asked };
  expect(await substances.doctor(request)).toMatchObject({ state: 'healthy', next: 'stuff here' });
  expect((await substances.doctor({ ...request, address: address.split('>ground')[0]! })).state).toBe('late');
  expect((await substances.doctor({ ...request, address: 'broken>ground 3/9/14/501' })).state).toBe('late');
  expect((await substances.doctor({ ...request, address: null })).state).toBe('late');
  const { take } = fixture();
  const answer = substances.verbs[0]!.answer;
  expect(await answer({ ...request, args: ['here'], flags: { why: '1' }, take })).toMatchObject({ value: { why: 'beds' } });
  expect(await answer({ ...request, args: ['show', 'clear ice'], flags: {}, take })).toMatchObject({
    value: { light: { lossPerM: expect.any(Array), scatterPerM: 2 } },
  });
});

it('carries ground conditions to the surface pass and honours a specified layer of a raw substance', async () => {
  const { recipeAt } = await import('../../../../src/engine/render/matter/surface/answers');
  const sample = fixture();
  const here = sure(await sure(await sample.take('substances')).of(asked));
  const cause = { age: 0, up: 1, edge: 0, own: .5 };
  const located = { stuffId: 'quartz', normal: spot.direction, roughness: .45, coveredM: .003, cause };
  const actual = sure(recipeAt({ surface: () => succeeded({ ...located, source: 'ground' }) }, here, spot));
  expect(actual.recipe).toEqual(sure(here.at(spot)).recipe);
  expect(actual.here).toMatchObject({ cause: { age: .4 }, weather: { wet: .2, kelvin: 250 } });
  const raw = sure(recipeAt({ surface: () => succeeded({ ...located, source: 'substance' }) }, here, spot));
  expect(raw.recipe).toMatchObject({ sub: [substance('quartz'), NONE, NONE, NONE], rough: .45, thickM: .003 });
  Object.assign(sample.water, { surfacePresent: true, warmthK: 1550, liquidRecord: { opticalBase: 'opaque' } });
  expect(sure(here.at(spot))).toMatchObject({ wet: 0, kelvin: 1550 });
});

it('carries the water column beneath ice into the sheet and never substitutes shingle for missing optics', async () => {
  const { take, water } = fixture();
  const request = { ...universe, ...asked, flags: {}, args: ['sheet', 'endless'], take };
  Object.assign(water, { surfacePresent: true, warmthK: 270, liquidRecord: { opticalBase: 'water' }, iceThicknessM: .6, iceCoverShare: 1 });
  const answer = substances.verbs[0]!.answer;
  expect(await answer(request)).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet', what: 'light from the water column' } });
  const deepReflectanceRgb = [.01, .02, .04];
  Object.assign(water, { column: { optics: { deepReflectanceRgb } } });
  const sheet = sure<unknown>(await answer(request)) as { panels: { waterReturn: number[] }[] };
  for (const panel of sheet.panels) expect(panel.waterReturn).toEqual(deepReflectanceRgb);
});

it('opens deposits and saved pattern edits without constructing the world life web', async () => {
  const lifeOf = vi.fn(async () => succeeded({ web: () => succeeded({ cover: { share: 0 }, place: { dry: { gravityMS2: 9.8 } } }) }));
  const climateOf = vi.fn(async (place: PlaceAsked) => succeeded({ at: () => succeeded({
    kelvin: 280, rainMmDay: 1, soilWetness: .2, snowCover: 0, windMS: [1, 0, 0], annualRunoffMYr: 0, sunlightWm2: 500, moment: place.moment,
  }) }));
  const providers = { id: 'sample', name: 'Sample', ticket: 'sample', gives: {
    minerals: { open: async () => ({ of: async () => succeeded({ at: () => succeeded({
      minerals: { quartz: 1 }, why: 'beds', rockId: 'sandstone', formation: { stratum: 'sediment', weathering: .2 },
      matter: { roughness: .4, grainM: .001, coat: 'snow', coatShare: 0 },
    }) }) }) },
    climate: { open: async () => ({ of: climateOf }) },
    waters: { open: async () => ({ of: async () => succeeded({ at: () => succeeded({
      surfacePresent: false, liquid: 'water', flowVectorBodyMS: [0, 0, 0], depthM: 0, waterTableM: 5,
      bodyKind: 'land', harbour: { highWaterM: 0, tidalRangeM: 0 }, wave: { significantHeightM: 0, swashDepthM: 0 },
      saltGKg: 0, riverDischargeM3S: 0,
    }) }) }) },
    life: { open: async () => ({ of: lifeOf }) },
  } } as unknown as Plug;
  const take = facesFor([substances, providers], universe)(substances);
  const answer = substances.verbs[0]!.answer;
  expect((await answer({ ...universe, ...asked, flags: {}, args: ['recipe', 'granite'], take })).ok).toBe(true);
  expect((await answer({ ...universe, ...asked, flags: {}, args: ['sheet', 'pebbles'], take })).ok).toBe(true);
  expect(climateOf).not.toHaveBeenCalled();
  expect(lifeOf).not.toHaveBeenCalled();
  const face = sure(await take('substances'));
  const base = sure(await face.of({ address: 'universe', moment: asked.moment }));
  const deposits = sure(await base.atDeposits!(asked));
  expect(deposits.deposits!(spot).climate.ok).toBe(true);
  expect(climateOf).toHaveBeenCalledTimes(1);
  expect(lifeOf).not.toHaveBeenCalled();
});
