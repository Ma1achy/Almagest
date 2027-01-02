import { expect, it } from 'vitest';
import { inWordsOf } from '../names/stand-in';
import { nextTurn } from '../../../src/core/workers/turn';
import { failed, succeeded } from '../../../src/core/result';
import { lifeWorldOf } from '../../../src/kinds/land/planet/living/life-of-body';
import { livingPlanet } from '../../../src/makers/land/planet-sites/living/of-body';
import { LIQUID_RECORDS } from '../../../src/makers/land/waters/liquids';
import { openLife } from '../../../src/session/life-web/face';
import { habitatAt } from '../../../src/session/life-web/habitat';
import plug from '../../../src/session/life-web/plug';
import type { PlaceAsked, Spot, Take } from '../../../src/universe/address/faces';
import { placeKey } from '../../../src/universe/address/place-key';
import { NONE } from '../../../src/universe/common';
import { makeSystem } from '../../../src/universe/systems/make';

const system = makeSystem({ seed: 1, mass: 1, age: 4.6, metals: 0, stars: 1 });
const sea = system.bodies.find(body => body.make === 'sea')!;
const planet = livingPlanet(system, sea);
const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: sea.id });

it('reuses the dated life web until an edit or a new date changes its inputs', async () => {
  let version = 0, reads = 0;
  let firstTurn: Promise<number> | undefined;
  const chemistry = { gases: planet.gases, pressurePa: sea.air, temperatureK: sea.warmth, ageGyr: system.spec.age };
  const answers = inWordsOf({
    changes: () => ({ version, records: [] }),
    ages: () => ({ body: sea, system: { system }, ageGyr: system.spec.age }),
    ground: () => ({ heatAt: () => succeeded(0.1), reliefAt: () => {
      firstTurn ??= nextTurn().then(() => reads);
      reads++;
      return succeeded(5);
    } }),
    minerals: () => ({ profile: { airSea: chemistry } }),
    climate: () => ({ yearAt: () => succeeded([]) }),
    waters: () => ({}),
  });
  const take = (async (name: keyof typeof answers) => succeeded({
    of: async () => succeeded(answers[name]()),
  })) as Take;
  const face = openLife(take, { how: NONE, seed: 11 });
  const first = await face.of({ address, moment: 0n });
  expect(first.ok).toBe(true);
  const built = reads;
  expect(built).toBeGreaterThan(0);
  expect(await firstTurn).toBeLessThan(built);
  const again = await face.of({ address, moment: 0n });
  expect(again).toEqual(first);
  expect(reads).toBe(built);
  version++;
  expect((await face.of({ address, moment: 0n })).ok).toBe(true);
  expect(reads).toBe(2 * built);
  expect((await face.of({ address, moment: 1n })).ok).toBe(true);
  expect(reads).toBe(3 * built);
});

it('reads both underwater depths through the addressed waters sampler', async () => {
  const samples: Spot[] = [];
  const answers = inWordsOf({
    ground: { reliefAt: () => succeeded(-60), heatAt: () => succeeded(0.1) },
    climate: { yearAt: () => succeeded([]) },
    minerals: { profile: {} },
    waters: { at: (spot: Spot) => {
      samples.push(spot);
      return succeeded({
        surfacePresent: true, liquid: 'water', liquidRecord: LIQUID_RECORDS.water,
        bodyKind: 'sea', depthM: 60, warmthK: 280, saltGKg: 35,
        column: { optics: { surfaceShare: Math.exp(0.1 * spot.heightM!) } },
      });
    } },
  });
  const take = (async (name: keyof typeof answers) => succeeded({
    of: async () => succeeded(answers[name]),
  })) as Take;
  const habitat = await habitatAt(take, { address, moment: 0n }, () => lifeWorldOf(planet, sea.radius, address, 0));
  if (!habitat.ok) expect.fail(habitat.error.kind);
  const read = habitat.value.waterAt([1, 0, 0], 0n, 40);
  expect(samples).toEqual([
    { direction: [1, 0, 0], cellM: 40, heightM: -5 },
    { direction: [1, 0, 0], cellM: 40, heightM: -40 },
  ]);
  if (!read.ok || !read.value) expect.fail('The dated sea column should answer');
  expect(read.value.salty).toBe(true);
  expect(read.value.dimsPerM[0]).toBeCloseTo(0.1, 12);
  expect(read.value.dimsPerM[1]).toBeCloseTo(0.1, 12);
});

it.each([true, false])('distinguishes a historic habitat refusal from unknown fuel recovery (historic refusal: %s)', async (historicRefusal) => {
  const historicFault = { kind: 'outside-law', law: 'test climate', says: 'Historic rainfall sample is missing' } as const;
  const dated: bigint[] = [];
  const opened: bigint[] = [];
  const chemistry = { gases: planet.gases, pressurePa: sea.air, temperatureK: sea.warmth, ageGyr: system.spec.age, sea: {} };
  const answers = inWordsOf({
    changes: () => ({ version: 0, records: [] }),
    ages: () => ({ body: sea, system: { system }, ageGyr: system.spec.age }),
    ground: () => ({ heatAt: () => succeeded(0.1), reliefAt: () => succeeded(30) }),
    minerals: () => ({ profile: { airSea: chemistry }, at: () => succeeded({ soil: { fertility: 0.8 } }) }),
    climate: (moment: bigint) => ({ yearAt: () => {
      dated.push(moment);
      return historicRefusal && moment < 0n ? failed(historicFault) : succeeded(Array.from({ length: 12 }, () => ({
        monthKelvin: 287, annualRainMYr: 1, annualRunoffMYr: 0.5, rainMmDay: 2.74,
        soilWetness: 0.99, sunlightWm2: 250, windSpeedMS: 4,
      })));
    } }),
    waters: () => ({ at: () => succeeded({ surfacePresent: false }) }),
  });
  const take = (async (name: keyof typeof answers) => succeeded({
    of: async ({ moment }: PlaceAsked) => {
      if (name === 'ages') opened.push(moment);
      return succeeded(answers[name](moment));
    },
  })) as Take;
  const universe = { how: NONE, seed: 11 };
  const lifeFace = openLife(take, universe);
  const life = await lifeFace.of({ address, moment: 0n });
  if (!life.ok) expect.fail(life.error.kind);
  const spot: Spot = { direction: [1, 0, 0], cellM: 5000 };
  expect(life.value.web(spot).ok).toBe(true);
  const readLife = (async (name: string) => name === 'life' ? succeeded(lifeFace) : take(name as keyof typeof answers)) as Take;
  expect(await plug.verbs[0]!.answer({ ...universe, take: readLife, address, moment: 0n, args: ['evolution'], flags: {} }))
    .toMatchObject({ ok: true, value: { address, moment: '0', stage: expect.any(String) } });
  expect(opened).toEqual([0n]);
  expect(await life.value.history?.()).toMatchObject({
    ok: true, value: {
      fossilFuelJ: { kind: 'part-not-in-yet', what: 'recoverable fuel from mature buried carbon' },
      rainMYr: 1,
    },
  });
  expect(opened).toEqual([0n]);
  if (historicRefusal) {
    expect(await life.value.fuels(spot)).toEqual(failed(historicFault));
  } else {
    expect((await life.value.fuels(spot)).ok).toBe(true);
  }
  expect(dated.some(moment => moment < 0n)).toBe(true);
});
