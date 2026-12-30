import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import farmland from '../../../../../src/makers/built/farmland/plug';
import type { CropRecipe } from '../../../../../src/makers/built/farmland/season';
import { buildCivilisationFromRecord, deriveWorldPeople, localToSphereDir } from '../../../../../src/makers/built/settlements';
import type { WaterReading } from '../../../../../src/makers/land/waters/face';
import type { ClimateSample } from '../../../../../src/makers/land/climate/sample';
import type { FarmFoodSupply } from '../../../../../src/makers/built/farmland/gives';
import type { Networks } from '../../../../../src/makers/built/networks/gives';
import type { Face, FaceName, Spot, Take } from '../../../../../src/universe/address/faces';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import { window, YEAR_S, YEAR_STEPS } from '../../../../../src/universe/time/clock';
import { NONE } from '../../../../../src/universe/common';
import { sampleCauses } from '../settlements/causes';
import { ground } from '../settlements/land';

const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' });
const how = { ...NONE, peoples: 1 }, seed = 101;
const causes = sampleCauses(3141, { bodyAddress: address });
const people = deriveWorldPeople(causes, { peoplesRarity: 1 }, { forcePresent: true, originMoment: 0n })!;
const abandonYear = 2401;
const record = { ...people, fall: { years: abandonYear, cause: 'test abandonment' } };
const survey = { surfaceFactory: () => ground, regionCount: 1, gridSize: 24, halfExtentM: 3600, maxSitesPerRegion: 2 };

async function valley(waterAt: (spot: Spot) => boolean = () => false, history = record, cultivars = false) {
  const take = (async (name: FaceName) => {
    if (name === 'peoples') return succeeded({ of: async ({ moment }: { moment: bigint }) => succeeded({ people: history,
      world: async () => succeeded(buildCivilisationFromRecord(history, moment, undefined, survey)),
    }) });
    if (name === 'waters') return succeeded({ of: async () => succeeded({
      at: (spot: Spot) => succeeded({ surfacePresent: waterAt(spot) } as WaterReading),
    }) });
    if (name === 'climate') return succeeded({ of: async ({ moment }: { moment: bigint }) => succeeded({
      sky: { yearS: YEAR_S, yearTurn0: 0, spinS: 86_400, spinWay: 1, locked: false, tiltRad: 0, eccentricity: 0, perihelionTurn: 0, noonTurn0: 0, suns: [] },
      at: () => succeeded({ monthKelvin: 290 + window(moment, YEAR_STEPS).share, rainMmDay: 3 } as ClimateSample),
    }) });
    if (name === 'life' && cultivars) {
      const recipes = (['grain', 'garden', 'orchard'] as const).map((food): CropRecipe => ({
        speciesId: 'valley-' + food, food, leastFertility: 0.4, workAboveC: 2, sowAboveC: 8, frostBelowC: 0,
        growthAboveC: 4, greenAtKDays: 40, ripeAtKDays: 160, cutAtKDays: 240, leaveStubbleS: YEAR_S / 12,
      }));
      return succeeded({ of: async () => succeeded({
        cropRecipes: () => succeeded([{ ...recipes[0], speciesId: 'absent-grain' }, ...recipes]),
        web: () => succeeded({ species: recipes.map(({ speciesId }) => ({ record: { id: speciesId }, growsGM2Yr: 1 })),
          place: { dry: { monthlyWarmthC: [-6, -2, 4, 9, 14, 20, 22, 19, 10, 7, 0, -3] } },
        }),
      }) });
    }
    return succeeded({ of: async () => succeeded({}) });
  }) as Take;
  const face = await farmland.gives.farmland.open(take);
  return { face, take: (async (name: FaceName) => name === 'farmland' ? succeeded(face) : take(name)) as Take };
}

it('reads addressed fields from the same settlement census throughout the year and after abandonment', async () => {
  const { face, take } = await valley();
  const moment = BigInt(abandonYear - 1) * YEAR_STEPS;
  const dry = await face.of({ address, moment });
  expect(dry.ok).toBe(true);
  if (!dry.ok) return;
  const region = dry.value.regions[0]!;
  const fields = region.cells.flatMap(cell => cell.fields);
  expect(fields.length).toBeGreaterThan(0);
  const first = (moment: bigint) => farmland.verbs[0]!.answer({ seed, how, address, moment, flags: {}, args: ['first'], take });
  expect(await first(moment)).toMatchObject({ ok: true, value: { field: fields[0], planMoment: String(moment) } });
  expect(await first(0n)).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
  expect(new Set(fields.map(field => field.address)).size).toBe(fields.length);
  expect(placeParts(fields[0]!.address)).toMatchObject({ ok: true, value: { body: 'A1', thing: expect.stringContaining('/farmland/') } });
  for (const season of [3n, 1n, 2n]) {
    const sameYear = await face.of({ address, moment: moment + season * YEAR_STEPS / 4n });
    expect(sameYear).toMatchObject({ ok: true, value: { planMoment: moment, regions: dry.value.regions } });
  }
  for (const years of [1000, 1, 100]) {
    const remains = await face.of({ address, moment: BigInt(abandonYear + years) * YEAR_STEPS });
    expect(remains).toMatchObject({ ok: true, value: { abandonedYears: years, planMoment: moment, regions: dry.value.regions } });
  }

  const field = fields.find(field => field.pattern !== 'pasture')!;
  const direction = localToSphereDir(region.centre, ...field.centreM, dry.value.radiusM);
  expect(dry.value.at({ direction: [...direction], cellM: 1 })).toMatchObject({ ok: true, value: { arableShare: expect.closeTo(1) } });
  expect(dry.value.at({ direction: [...direction], cellM: region.spanM * 3 })).toMatchObject({ ok: true, value: {
    arableShare: expect.closeTo(fields.filter(field => field.pattern !== 'pasture').reduce((sum, field) => sum + field.planAreaM2, 0) / (region.spanM * 3) ** 2),
  } });
  const why = await farmland.verbs[0]!.answer({ address, moment, take, how, seed, args: ['why', field.address], flags: {} });
  expect(why).toMatchObject({ ok: true, value: { field, crop: { ok: false, error: { kind: 'part-not-in-yet', what: 'crop recipes for living species' } } } });
});

it('uses a cultivar from the local life web and leaves no tended crop after the people go', async () => {
  const { face } = await valley(() => false, record, true), moment = 2400n * YEAR_STEPS;
  const sample = await face.of({ address, moment });
  expect(sample.ok).toBe(true);
  if (!sample.ok) return;
  const field = sample.value.regions.flatMap(region => region.cells).flatMap(cell => cell.fields).find(field => field.use === 'grain')!;
  expect(await sample.value.crop(field.address)).toMatchObject({ ok: true, value: { stage: 'bare', calendar: { speciesId: 'valley-grain', sowMonth: 3 } } });
  const later = await face.of({ address, moment: BigInt(abandonYear + 1) * YEAR_STEPS });
  expect(later.ok).toBe(true);
  if (later.ok) expect(await later.value.crop(field.address)).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
});

it('returns a conserved food account from the existing network face for the addressed region', async () => {
  const valleyVisit = await valley(), moment = 2400n * YEAR_STEPS;
  const reading = await valleyVisit.face.of({ address, moment });
  expect(reading.ok).toBe(true);
  if (!reading.ok) return;
  const region = reading.value.regions[0]!, field = region.cells[0]!.fields[0]!;
  const networks: Networks & FarmFoodSupply = {
    nets: () => failed({ kind: 'part-not-in-yet', what: 'unused nets' }),
    flow: () => failed({ kind: 'part-not-in-yet', what: 'unused flow' }),
    foodLog(regionAddress: string) {
      expect(regionAddress).toBe(region.address);
      return succeeded({ from: moment, openingG: 0n, capacityG: 90n, events: [
        { id: 'crop', moment, kind: 'harvest', massG: 90n, field: field.address, speciesId: 'valley-grain' },
        { id: 'meals', moment, kind: 'ration', massG: 50n },
      ] });
    },
  };
  const networksFace: Face<Networks> = { of: async () => succeeded(networks) };
  const take = (async (name: FaceName) => name !== 'networks' ? valleyVisit.take(name) : succeeded(networksFace)) as Take;
  expect(await farmland.verbs[0]!.answer({ address, moment, take, how, seed, args: ['food', region.address], flags: {} })).toMatchObject({
    ok: true, value: { grownG: 90n, eatenG: 50n, storedG: 40n },
  });
});

it('asks for one valley across three ages, four seasons and three dates after its people left', async () => {
  const milestones = (['farming', 'masonry-cities', 'electricity-radio'] as const).map((id, i) => {
    const elapsedYears = 1200 + 400 * i;
    return { id, elapsedYears, reachedMoment: BigInt(elapsedYears) * YEAR_STEPS, cause: 'test milestones' };
  });
  const { take } = await valley(() => false, { ...record, milestones });
  const region = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1', thing: 'region/0' });
  const ask = { address, moment: 2400n * YEAR_STEPS, take, how, seed, args: ['proof', region], flags: {} };
  const proof = await farmland.verbs[0]!.answer(ask);
  expect(proof).toMatchObject({ ok: true, value: {
    valley: region, missingAges: [], readings: [
      ...milestones.flatMap(age => [0, 1, 2, 3].map(quarter => ({
        label: `${age.id} ${quarter + 1}`, moment: String(age.reachedMoment + BigInt(quarter) * YEAR_STEPS / 4n),
        reading: { ok: true, value: { warmthK: 290 + quarter / 4, abandonedYears: null } },
      }))),
      ...[1, 100, 1000].map(year => ({
        label: `${year} years after abandonment`, reading: { ok: true, value: { abandonedYears: year,
          food: { ok: false, error: { kind: 'part-not-in-yet', what: 'measured harvest, food transfers and stores for the region' } },
          missing: expect.arrayContaining([{ kind: 'part-not-in-yet', what: expect.stringContaining('food accounts') }]),
        } },
      })),
    ],
  } });
});

it('leaves submerged land standing and passes through a water reading failure', async () => {
  const wet = await valley(() => true), moment = 2400n * YEAR_STEPS;
  const reading = await wet.face.of({ address, moment });
  expect(reading.ok).toBe(true);
  if (reading.ok) expect(reading.value.regions.flatMap(region => region.cells)).toHaveLength(0);
  const unavailable = failed({ kind: 'part-not-in-yet', what: 'dated waters' });
  const take = (async (name: FaceName) => name === 'waters' ? succeeded({ of: async () => unavailable }) : wet.take(name)) as Take;
  const farm = await farmland.gives.farmland.open(take);
  expect(await farm.of({ address, moment })).toEqual(unavailable);
});
