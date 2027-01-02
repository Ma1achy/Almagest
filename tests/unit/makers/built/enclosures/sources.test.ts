import { expect, it } from 'vitest';
import { unit } from '../../../../../src/core/math/vec';
import { failed, succeeded } from '../../../../../src/core/result';
import type { Answer, Faces, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { YEAR_STEPS } from '../../../../../src/universe/time/clock';
import plug from '../../../../../src/makers/built/enclosures/plug';
import smallBodies from '../../../../../src/makers/cosmos/small-bodies/plug';
import spaceWorks from '../../../../../src/makers/built/space-works/plug';
import { momentAfterYears } from '../../../../../src/makers/built/space-works/units';
import { peopleOf, sunlikeSystem } from '../space-works/home';

const galaxy = '10/273/448/247/0', star = [8, 12, 3, 0, 17] as const;
const universe = { seed: 309, how: { peoples: 1, imagined: 0 } };
function takeFrom(faces: Partial<Faces>): Take {
  return async name => {
    const face = faces[name];
    return face ? succeeded(face) : failed({ kind: 'not-in-yet', face: name, asker: 'enclosures' });
  };
}
function value<T>(answer: Answer<T>) {
  if (!answer.ok) throw Error(JSON.stringify(answer.error));
  return answer.value;
}

it('opens seeded works without a supplied habitat plan and reads commissioning conditions from the host faces', async () => {
  const { system, home } = sunlikeSystem(universe.seed);
  const host = { galaxy, star, body: home.id };
  const parent = placeKey(host);
  const people = { ...peopleOf(system, home), bodyAddress: parent };
  const moment = momentAfterYears(people.originMoment, people.plan.steps.stars.firstReachedYears! + 300);
  const works = await spaceWorks.gives.works.open(takeFrom({
    births: { async of(asked) { return succeeded({ ...asked, system } as import('../../../../../src/universe/births/types').SystemAtMoment); } },
    peoples: { async of(asked) {
      return asked.address === parent ? succeeded({ people, sites: () => succeeded([]) })
        : failed({ kind: 'nothing-there', address: asked.address, what: 'people' });
    } },
  }), universe);
  const changes: Faces['changes'] = { async of() { return succeeded({ records: [], state: 'as made', version: 0, value: () => undefined, tile: () => undefined }); } };
  const when: bigint[] = [];
  const climate: Faces['climate'] = { async of(asked) {
    expect(asked.address).toBe(parent);
    when.push(asked.moment);
    return succeeded({ sky: { spinS: 1e8, yearS: 3e7, noonTurn0: 0, spinWay: 1 },
      forcing: { sampleAt: () => ({ elevationM: 0 }) }, at: () => succeeded({ sunlightWm2: 500, kelvin: 290 }) } as unknown as import('../../../../../src/makers/land/climate/gives').Climate);
  } };
  const weather: Faces['weather'] = { async of() {
    return succeeded({ at: () => succeeded({ pressurePa: 100000, temperatureK: 310, densityKgM3: 1.8,
      wind: { meanMS: [5, 12, 0] } }) } as unknown as import('../../../../../src/makers/land/weather/gives').Weather);
  } };
  const waters: Faces['waters'] = { async of(asked) {
    const tideM = asked.moment === moment + YEAR_STEPS ? 3 : 0;
    return succeeded({ at: ({ heightM = 0 }) => succeeded({
      surfacePresent: true, depthM: 400 + tideM, iceThicknessM: 0, surfaceLevelM: 2 + tideM, flowVectorBodyMS: [2, 0, 0],
      wave: { heightM: 1, significantHeightM: 2 }, column: { warmthK: 278, densityKgM3: 1025, pressurePa: 100000 - heightM * 10000,
        optics: { totalVisibleWm2: 0 }, vent: { active: false } },
    } as import('../../../../../src/makers/land/waters/face').WaterReading) });
  } };
  const debris = await smallBodies.gives['small-bodies'].open(takeFrom({
    ages: { async of() { return succeeded({ system: { system } } as import('../../../../../src/universe/ages/face').AgeState); } },
  }));
  const crust: Faces['crust'] = { async of() {
    return succeeded({ at: () => succeeded({ edge: 'none' as const, edgeM: 0, heatWm2: 0.1, crustMyr: 10,
      continental: true, driftMS: [0, 0, 0] as [number, number, number], nearVent: false }) });
  } };
  const contact: Faces['contact'] = { async of() {
    return succeeded({ sweep: (atM: [number, number, number]) => succeeded({
      atM, normal: unit(atM), what: 'rock', stuffId: 'granite',
    }) } as unknown as import('../../../../../src/engine/simulate/solid/gives').Contact);
  } };
  const providers = { crust, contact, works, changes, climate, weather, waters, 'small-bodies': debris };
  const face = await plug.gives.enclosures.open(takeFrom(providers));
  const read = async (id: string, date = moment) => value(await face.of({ address: placeKey({ ...host, thing: 'habitat-' + id }), moment: date }));
  const cloud = await read('air-garden');
  expect(cloud.settlement!.survey.support.liftN).toBeGreaterThan(0);
  const future = await read('air-garden', moment + YEAR_STEPS);
  expect(future.settlement!.location.positionM).not.toEqual(cloud.settlement!.location.positionM);
  expect(when).toEqual([cloud.settlement!.began, cloud.settlement!.began]);
  expect((await read('shelf')).settlement!.survey.pressureStressPa).toBeGreaterThan(0);
  expect((await read('current-raft')).settlement!.survey.support.freeboardM).toBeGreaterThan(2);
  expect((await read('rim')).settlement!.survey.support.periodS).toBeGreaterThan(0);
  const port = await read('tide-port');
  const high = await read('tide-port', moment + YEAR_STEPS);
  expect(high.settlement!.location.heightM - port.settlement!.location.heightM).toBe(3);
  expect(high.settlement!.location.direction).toEqual(port.settlement!.location.direction);
  const wreck = await read('current-raft', cloud.settlement!.left! + 500n * YEAR_STEPS);
  expect(wreck.settlement!.location.heightM).toBe(-398);
  expect(wreck.pressurePa).toBe(4100000);
  const mine = await read('quarry');
  expect(mine.settlement!.location.anchor).toContain('>thing ');
  const take = takeFrom({ ...providers, enclosures: face });
  for (const place of [cloud, await read('shelf'), mine, await read('rim')]) {
    const proof = await plug.verbs[0]!.answer({ ...universe, address: place.address, moment, take, args: ['proof'],
      flags: { toward: '0,0,-1', cell: '1' } });
    if (!proof.ok) throw Error(JSON.stringify(proof.error));
    expect(proof.value).toMatchObject({
      alive: { trace: expect.arrayContaining([expect.objectContaining({ level: 'street' })]) },
      after: { moment: place.settlement!.left! + 500n * YEAR_STEPS, settlement: { people: 0 } },
    });
  }
  const sheet = await plug.verbs[0]!.answer({ ...universe, address: parent, moment, take, args: ['sheet'], flags: {} });
  if (!sheet.ok) throw Error(JSON.stringify(sheet.error));
  const rows = (sheet.value as { rows: { people?: number; name: string; powerW: number; spanM: number; gravityMS2: number }[] }).rows;
  expect(rows.filter(row => row.people)).toHaveLength(20);
  const without = await plug.gives.enclosures.open(takeFrom({ works, changes, climate, crust }));
  expect(await without.of({ address: cloud.address, moment })).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'weather' } });
});

it('starts a colony only once its actual lane, lifts or abandoned ship are available', async () => {
  const { expeditionAt } = await import('../../../../../src/makers/built/anywhere/space');
  const { habitatBases } = await import('../../../../../src/makers/built/anywhere/bases');
  const stations = ['low', 'still', 'close-to-star'].map((orbitUse, i) => ({
    record: { foundedMoment: 0n, placement: { hostBodyId: 'A', orbitUse }, buildDurationYears: 1 + i,
      abandonedAfterYears: 20 + i, propulsion: i === 1 ? {} : undefined },
  }));
  const greatWorks = [9, 6, 8, 7].map(buildDurationYears => ({
    record: { foundedMoment: 0n, hostBodyId: 'A', anchorLongitudeRad: buildDurationYears / 2, buildDurationYears },
  }));
  const works = { stations, greatWorks } as unknown as import('../../../../../src/makers/built/space-works/gives').Works;
  const start = (id: string) => expeditionAt(works, 'A', habitatBases.find(base => base.id === id)!, 2n * YEAR_STEPS);
  expect(start('plate')).toBe(3n * YEAR_STEPS);
  expect(start('rim')).toBe(2n * YEAR_STEPS);
  expect(start('summit')).toBe(6n * YEAR_STEPS);
  expect(start('girdle')).toBe(9n * YEAR_STEPS);
  expect(start('dock')).toBe(20n * YEAR_STEPS);
  expect(start('hulk')).toBe(21n * YEAR_STEPS);
});
