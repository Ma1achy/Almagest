import { expect, it } from 'vitest';
import { spinRadS } from '../../../../../src/core/physics/dynamics/shell';
import { failed, succeeded } from '../../../../../src/core/result';
import type { EnclosureShape, EnclosureSite, LandscapeService, WorksWithEnclosureSites } from '../../../../../src/makers/built/enclosures/gives';
import plug from '../../../../../src/makers/built/enclosures/plug';
import { POWER_CHANGE } from '../../../../../src/makers/built/enclosures/power';
import drumDesign from '../../../../../src/makers/built/made/records/base/drum-city.json';
import type { EvaluatedStationWork } from '../../../../../src/makers/built/space-works/levels';
import type { Changes } from '../../../../../src/names/change/gives';
import type { ChangeRecord } from '../../../../../src/names/change/record';
import type { FieldSite } from '../../../../../src/search/field/site';
import type { VerbAsk, Visit } from '../../../../../src/session/plug/contract';
import type { Answer, Face, Faces, Spot, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { steps } from '../../../../../src/universe/time/clock';

const location = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as const, body: 'A1' };
const host = placeKey(location);
const address = placeKey({ ...location, thing: 'drum' });
const spot: Spot = { direction: [0, 0, -1], cellM: 20 };
const { radius: radiusM, length: lengthM, pressure: airPa, gravity: gravityMS2, work: powerW } = drumDesign.need;
const recipe = { v: 1, base: drumDesign.id, lent: [], numbers: {}, choices: {} } as const;
const universe = { seed: drumDesign.seed, how: { peoples: 1, imagined: 0 } };
const omegaRadS = spinRadS(gravityMS2, radiusM);
const station = {
  record: {
    address, name: drumDesign.id, seed: drumDesign.seed, recipe, medium: 'air',
    spin: { radiusM, lengthM, rimGravityMs2: gravityMS2, omegaRadS, pairedCounterRotating: false },
  },
  lifecycle: { stage: 'kept', currentPressurePa: airPa, currentSpinOmegaRadS: omegaRadS },
  activePowerW: powerW,
} as unknown as EvaluatedStationWork;

function takeFrom(faces: Partial<Faces>): Take {
  return async name => {
    const face = faces[name];
    return face ? succeeded(face) : failed({ kind: 'not-in-yet', face: name, asker: plug.id });
  };
}

function providers(stations = [station], records: readonly ChangeRecord[] = [], enclosureSite?: WorksWithEnclosureSites['enclosureSite']) {
  const works: Face<WorksWithEnclosureSites> = { async of(asked) {
    expect(asked.address).toBe(host);
    return succeeded({ stations, greatWorks: [], enclosureSite } as unknown as WorksWithEnclosureSites);
  } };
  const changes: Face<Changes> = { async of(asked) {
    expect(asked.address).toBe(address);
    return succeeded({ records, state: 'as made', version: records.length, value: () => undefined, tile: () => undefined });
  } };
  return takeFrom({ works, changes });
}

function good<T>(answer: Answer<T>) {
  if (!answer.ok) throw Error(JSON.stringify(answer.error));
  return answer.value;
}

function cut(since: bigint): ChangeRecord {
  return {
    address: {
      galaxy: { level: 10, cell: [273, 448, 247], path: [0] },
      star: { in: location.star, seed: 1, at: [0, 0, 0], light: 1, age: 4.5, metals: 0 },
      body: location.body, thing: 'drum',
    },
    op: 'set', field: POWER_CHANGE, value: 0, since: String(since), order: 0,
  };
}

const held: LandscapeService['held'] = {
  elevationM: 0, depthM: 0, slope: 0, aspectSun: 0,
  monthlyWarmthC: [16, 24], monthlyRainMm: [100, 200], meanWarmthC: 20, coldestMonthC: 16, warmestMonthC: 24,
  rainMmYr: 300, wetness: 1, lightShare: 0.8, soilShare: 0.5, saltPpt: 0, dimsPerM: [0, 0],
  oxygenShare: 0.21, heatWm2: 0, windMS: 0,
};
const passive = {
  lightShare: 0.2, monthlyRainMm: [10, 20], rainMmYr: 30,
  warmthC: 0, warmthTimeS: 100, wetness: 0.2, drainageTimeS: 200,
};

it('opens the dated drum on its work address and puts ground on opposite sides of the air', async () => {
  const face = await plug.gives.enclosures.open(providers());
  const drum = good(await face.of({ address, moment: 0n }));
  expect(drum).toMatchObject({ address, recipe, shape: 'cylinder', areaM2: 2 * Math.PI * radiusM * lengthM, gravityMS2, airPa, working: true });
  expect(good(drum.at(spot))).toEqual({ pointM: [0, 0, -radiusM], up: [-0, -0, 1] });
  expect(good(drum.at({ ...spot, direction: [0, 0, 1] }))).toEqual({ pointM: [0, 0, radiusM], up: [-0, -0, -1] });
  expect(drum.at({ ...spot, direction: [0, 1, 0] })).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
  expect(drum.at({ ...spot, cellM: 0 })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(drum.at({ ...spot, direction: [1, 1, 1] })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(drum.conditions(spot)).toEqual(failed({ kind: 'part-not-in-yet', what: 'light, weather and soil inside this drum' }));
});

it('uses the current spin and hull pressure, even after a power cut', async () => {
  const slow = { ...station, lifecycle: { ...station.lifecycle, currentSpinOmegaRadS: omegaRadS / 2, currentPressurePa: airPa / 2 } };
  const face = await plug.gives.enclosures.open(providers([slow], [cut(0n)]));
  const drum = good(await face.of({ address, moment: steps(4) }));
  expect(good(drum.downAt!([0, 0, radiusM / 2]))[2]).toBeCloseTo(gravityMS2 / 8);
  expect(good(drum.downAt!([0, 0, 0]))).toEqual([0, 0, 0]);
  expect(drum).toMatchObject({ gravityMS2: gravityMS2 / 4, airPa: airPa / 2, areaM2: 2 * Math.PI * radiusM * lengthM,
    power: { powerW: 0, working: false, cutAt: 0n, withoutPowerS: 4 }, working: false });
});

it('propagates unavailable faces and does not substitute a station for a different thing', async () => {
  const face = await plug.gives.enclosures.open(takeFrom({}));
  expect(await face.of({ address, moment: 0n })).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'works' } });
  const there = await plug.gives.enclosures.open(providers());
  const other = placeKey({ ...location, thing: 'another-drum' });
  expect(await there.of({ address: other, moment: 0n })).toMatchObject({ ok: false, error: { kind: 'nothing-there', address: other } });
  const refused = failed({ kind: 'part-not-in-yet', what: 'closed floor at this date' });
  const surveyed = await plug.gives.enclosures.open(providers([station], [], () => refused));
  expect(await surveyed.of({ address, moment: 0n })).toBe(refused);
});

it.each<EnclosureShape>(['cylinder', 'wheel', 'ring', 'dome', 'sea-hull', 'cavern', 'balloon'])(
  'uses the same dated conditions contract for a %s',
  async shape => {
    const seen: Spot[] = [];
    const closed = failed({ kind: 'nothing-there', address, what: 'a street behind this sealed hatch' });
    const site: EnclosureSite = {
      address, name: 'Test enclosure', seed: 1, recipe, shape, areaM2: 100, airPa, gravityMS2, powerW, working: true,
      at: () => succeeded({ pointM: [0, 0, 0], up: [0, 0, 1] }),
      walk: () => closed,
      landscape: here => { seen.push(here); return succeeded({ held, passive }); },
    };
    const at = steps(10), late = at + steps(100);
    const face = await plug.gives.enclosures.open(providers([], [cut(at)], () => succeeded(site)));
    const when = async (moment: bigint) => good(await face.of({ address, moment }));
    const after = await when(late);
    expect(after.walk!(spot)).toBe(closed);
    const lateWeather = good(after.conditions(spot));
    expect(lateWeather).toMatchObject({
      lightShare: 0.2, monthlyRainMm: [10, 20], rainMmYr: 30, soilShare: held.soilShare,
      gravityMS2, pressurePa: airPa,
    });
    expect(lateWeather.meanWarmthC).toBeCloseTo(20 / Math.E);
    expect(lateWeather.wetness).toBeCloseTo(0.2 + 0.8 / Math.sqrt(Math.E));
    const atCut = await when(at), prior = await when(at - 1n);
    expect(good(atCut.conditions(spot))).toMatchObject({ meanWarmthC: 20, wetness: 1, lightShare: 0.2 });
    expect(good(prior.conditions(spot))).toMatchObject({ ...held, pressurePa: airPa });
    expect(good((await when(late)).conditions({ ...spot, cellM: 80 }))).toEqual(lateWeather);
    expect(seen.map(s => s.cellM)).toEqual([20, 20, 20, 80]);
  },
);

it('reads the field and files the power cut through the visit', async () => {
  const from = providers(), face = await plug.gives.enclosures.open(from);
  const take = takeFrom({ enclosures: face });
  const ask: VerbAsk = { ...universe, address, moment: 0n, args: ['summary'], flags: {}, take };
  const [verb] = plug.verbs;
  const summary = await verb!.answer(ask);
  expect(summary).toMatchObject({ ok: true, value: { address, power: { powerW } } });
  expect(summary.ok && JSON.stringify(summary.value, (_, value) => typeof value === 'bigint' ? String(value) : value)).not.toMatch(/"conditions"|"at"/);
  expect(await plug.doctor(ask, take)).toMatchObject({ state: 'healthy' });
  const [field] = await plug.fields.open();
  expect(good(await field!.from!({ address, moment: 0n }, take))({} as FieldSite)).toBe(powerW);
  const posted: unknown[] = [];
  const visit = { async change(...parts: Parameters<Visit['change']>) { posted.push(parts); return succeeded(undefined); } } as Visit;
  expect(await verb!.answer({ ...ask, visit, args: ['cut'] })).toEqual(succeeded({ address, cutAt: 0n, powerW: 0 }));
  expect(posted).toEqual([[address, POWER_CHANGE, 0]]);
  expect(await verb!.answer({ ...ask, args: ['why'] })).toMatchObject({ ok: true, value: { powerSource: 'Dated work supply' } });
  expect(await verb!.answer({ ...ask, args: ['sample'], flags: { toward: '0,0,1', cell: '20' } })).toMatchObject({
    ok: true, value: { pointM: [0, 0, radiusM] },
  });
});

it('keeps a saved shutdown date when reading or attempting to cut power from an earlier date', async () => {
  const at = steps(10), face = await plug.gives.enclosures.open(providers([station], [cut(at)]));
  const early = good(await face.of({ address, moment: 0n }));
  expect(early.power).toEqual({ cutAt: at, powerW, working: true });
  const visit = { async change() { throw Error('Would overwrite the saved cut'); } } as unknown as Visit;
  const take = takeFrom({ enclosures: face });
  const answer = await plug.verbs[0]!.answer({ ...universe, address, moment: 0n, args: ['cut'], flags: {}, take, visit });
  expect(answer).toMatchObject({ ok: false, error: { kind: 'outside-law', says: 'This enclosure already has a saved power cut' } });
});

it('samples a drum from the seeded works maker through the registered face', async () => {
  const { peopleOf, sunlikeSystem } = await import('../space-works/home');
  const { default: spaceWorks } = await import('../../../../../src/makers/built/space-works/plug');
  const { momentAfterYears } = await import('../../../../../src/makers/built/space-works/units');
  const { system, home } = sunlikeSystem(309);
  const parent = placeKey({ ...location, body: home.id });
  const star = placeKey({ galaxy: location.galaxy, star: location.star });
  const people = { ...peopleOf(system, home), bodyAddress: parent };
  const starsAt = people.plan.steps.stars.firstReachedYears;
  if (starsAt === null) throw Error('The fixture people must reach the stars');
  const moment = momentAfterYears(people.originMoment, starsAt + 300);
  const makers = takeFrom({
    births: { async of(asked) {
      expect(asked).toEqual({ address: star, moment });
      return succeeded({ address: star, moment, system } as import('../../../../../src/universe/births/types').SystemAtMoment);
    } },
    peoples: { async of(asked) {
      return asked.address === parent ? succeeded({ people, sites: () => succeeded([]) })
        : failed({ kind: 'nothing-there', address: asked.address, what: 'peoples' });
    } },
  });
  const works = await spaceWorks.gives.works.open(makers, { ...universe, seed: 309 });
  const made = good(await works.of({ address: parent, moment }));
  const built = made.stations.find(({ record, lifecycle }) =>
    record.medium === 'air' && record.spin && !record.spin.pairedCounterRotating && lifecycle.stage === 'kept',
  );
  expect(built).toBeDefined();
  if (!built) return;
  const face = await plug.gives.enclosures.open(takeFrom({
    works,
    changes: { async of() { return succeeded({ records: [], state: 'as made', version: 0, value: () => undefined, tile: () => undefined }); } },
  }));
  const drum = good(await face.of({ address: built.record.address, moment }));
  const known = good(drum.at(spot)), overhead = good(drum.at({ ...spot, direction: [0, 0, 1] }));
  expect(drum.recipe).toEqual(built.record.recipe);
  expect(known.pointM[2]).toBe(-built.record.spin!.radiusM);
  expect(overhead.pointM[2]).toBe(built.record.spin!.radiusM);
});
