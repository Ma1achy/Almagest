import { enclosureFields } from '../../../../../src/makers/built/enclosures/field';
import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { byName } from '../../../../../src/core/random/chain';
import type { Answer, Faces, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { YEAR_STEPS, steps } from '../../../../../src/universe/time/clock';
import { habitatBases, variant } from '../../../../../src/makers/built/anywhere/bases';
import { habitatAt, type HabitatPlan } from '../../../../../src/makers/built/anywhere/habitat';
import type { WorksWithEnclosureSites } from '../../../../../src/makers/built/enclosures/gives';
import plug from '../../../../../src/makers/built/enclosures/plug';

const host = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as const, body: 'A1' };
const left = 100n * YEAR_STEPS;
const late = left + 500n * YEAR_STEPS;
const spot = { direction: [0, 0, -1] as [number, number, number], cellM: 1 };

function proposal(id: string): HabitatPlan {
  const address = placeKey({ ...host, thing: id });
  const seed = byName(309, 'community', address);
  const original = habitatBases.find(base => base.id === id)!;
  const design = variant(original, seed);
  const submerged = original.carrier.kind === 'bed' || original.carrier.kind === 'ice';
  const space = ['rock', 'space', 'salvage'].includes(original.site);
  return {
    ...design,
    colony: { address, seed, began: 0n, left, joins: [{ moment: YEAR_STEPS, people: 12 }, { moment: YEAR_STEPS * 2n, people: 8 }],
      repairs: [YEAR_STEPS * 5n], airPa: 100000, warmthK: 295, spinMS2: 8, roomM2: 36, personKg: 65,
      demandW: 2400, availableW: 1e14, availableKg: 1e17 },
    outside: {
      pressurePa: space ? 0 : submerged ? 2e6 : 100000, gravityMS2: space ? 0.1 : 9,
      radiusM: 6e6, direction: [1, 0, 0], velocityMS: [0, 10, 0], lightWm2: 900,
      temperatureK: space ? 210 : submerged ? 278 : 318, heatWm2: 100, heightM: space ? 3e6 : 100,
      gasKgMol: 0.044, dawnMS: 0.01, ground: { gradeTan: 0, bearingPa: 1e8, traction: 0.6, rail: false },
      ...original.site === 'sea' && { sea: { depthM: 200, densityKgM3: 1025, waveM: 1, bottomM: 200,
        iceM: original.carrier.kind === 'ice' ? 10 : 0, nearVent: true } },
      orbit: { hostMassKg: 6e24, axisM: 9e6, clearM: 7e6, outerM: 2e8, dayS: 86400, lifetimeS: 1e13 },
    },
  };
}

function value<T>(answer: Answer<T>) {
  if (!answer.ok) throw Error(JSON.stringify(answer.error));
  return answer.value;
}

function withPlans(plans: readonly HabitatPlan[]): Take {
  const works = { stations: [], greatWorks: [], enclosurePlans: () => succeeded(plans) } as unknown as WorksWithEnclosureSites;
  const faces: Partial<Faces> = {
    works: { async of() { return succeeded(works); } },
    changes: { async of() { return succeeded({ records: [], version: 0, state: 'as made', value: () => undefined, tile: () => undefined }); } },
  };
  return async name => faces[name] ? succeeded(faces[name]) : failed({ kind: 'not-in-yet', face: name, asker: 'enclosures' });
}

it.each([['air-garden', 'fallen'], ['shelf', 'flooded'], ['quarry', 'burst'], ['rim', 'burst']] as const)(
  'takes a continuous reading from outside %s through a street before and 500 years after abandonment', async (id, end) => {
    const plan = proposal(id), address = plan.colony.address;
    const face = await plug.gives.enclosures.open(withPlans([plan]));
    const read = async (moment: bigint) => value(await face.of({ address, moment }));
    const after = await read(late), alive = await read(left - 1n);
    expect(after.settlement).toMatchObject({ stage: end, people: 0 });
    expect(after.airPa).toBeLessThan(alive.airPa);
    expect(alive.settlement).toMatchObject({ stage: 'mended', people: 20 });
    expect((await read(0n)).settlement?.stage).toBe('building');
    expect((await read(YEAR_STEPS)).settlement?.stage).toBe('growing');
    expect((await read(2n * YEAR_STEPS)).settlement?.stage).toBe('joined');
    expect((await read(late)).settlement).toEqual(after.settlement);
    const trace = value(alive.walk!(spot));
    expect(trace.map(item => item.level)).toEqual(['mark', 'shell', 'district', 'street', 'room']);
    expect(value(after.walk!(spot))).toEqual(trace);
    expect(value(alive.walk!({ ...spot, cellM: 1e9 }))).toEqual(trace.slice(0, 1));
    expect(value(alive.walk!({ ...spot, cellM: 3 }))).toEqual(trace.slice(0, 4));
    expect(value(alive.conditions(spot)).meanWarmthC).toBeCloseTo(21.85);
    expect(value(after.conditions(spot)).meanWarmthC).toBeCloseTo(plan.outside.temperatureK - 273.15);
    expect(value(after.conditions(spot)).wetness).toBe(end === 'flooded' ? 1 : 0);
    expect(await face.of({ address, moment: -1n })).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
  },
);

it('keeps a drifting address, stable variants, lent parts, and separate paired neighbourhoods', async () => {
  const raft = proposal('current-raft'), twin = proposal('twins');
  const early = value(habitatAt(raft, steps(10))), later = value(habitatAt(raft, steps(20)));
  expect(early.address).toBe(later.address);
  expect(early.settlement!.location.positionM).not.toEqual(later.settlement!.location.positionM);
  expect(value(habitatAt(raft, steps(10))).settlement).toEqual(early.settlement);
  expect(variant(raft.base, 1, twin.base, 0.5).recipe.lent[0]?.from).toBe(twin.base.id);
  expect(variant(raft.base, 1).base.deck.widthM).not.toBe(variant(raft.base, 2).base.deck.widthM);
  const face = await plug.gives.enclosures.open(withPlans([twin]));
  const here = value(await face.of({ address: twin.colony.address, moment: YEAR_STEPS }));
  const row = twin.base.deck;
  const pairedM = 2 * row.widthM + 2 * twin.base.skin.wallM;
  expect(here.interior!.spanM).toBeCloseTo(Math.max(pairedM, 2 * row.radiusM!));
  const shoal = proposal('shoal');
  const spanM = value(habitatAt(shoal, YEAR_STEPS)).interior!.spanM;
  expect(spanM).toBeGreaterThan(shoal.base.deck.copies * shoal.base.deck.widthM);
  expect(value(here.walk!(spot, 0))[4]!.seed).not.toBe(value(here.walk!(spot, 1))[4]!.seed);
  expect(here.walk!(spot, 2)).toMatchObject({ ok: false });
  expect(value(here.at({ ...spot, direction: [0, 0, 1] })).up[2]).toBe(-1);
  expect(value(here.at(spot)).up[2]).toBe(1);
});

it('makes at least twenty distinct supported sites from the same kit with a physical budget for each', () => {
  const plans = habitatBases.map(base => proposal(base.id));
  expect(new Set(plans.map(plan => plan.colony.address)).size).toBe(plans.length);
  const accepted = plans.map(plan => habitatAt(plan, YEAR_STEPS)).filter(answer => answer.ok);
  expect(accepted.length).toBeGreaterThanOrEqual(20);
  for (const { value: place } of accepted) {
    expect(place.settlement!.survey.heatW).toBeLessThanOrEqual(place.settlement!.survey.coolingW);
    expect(place.settlement!.survey.spanM).toBeGreaterThan(0);
    expect(place.settlement!.people).toBeGreaterThan(0);
    expect(place.powerW).toBeGreaterThan(0);
    expect(value(place.at(spot)).up[2]).toBe(1);
  }
});

it('answers with a numbered sheet, named refusals and dated street overlays through the registered verb', async () => {
  const plans = habitatBases.map(base => proposal(base.id));
  const from = withPlans(plans);
  const face = await plug.gives.enclosures.open(from);
  const take: Take = async name => name === 'enclosures' ? succeeded(face as Faces[typeof name]) : from(name);
  const [card] = plug.verbs;
  const ask = (action: string, address: string, moment = left - 1n) => card!.answer({
    seed: 309, how: { peoples: 1, imagined: 0 }, moment, address, take, args: [action], flags: { cell: '1', toward: '0,0,-1' },
  });
  const sheet = await ask('sheet', placeKey(host));
  if (!sheet.ok) throw Error(JSON.stringify(sheet.error));
  const { rows, refused } = sheet.value as { rows: object[]; refused: object[] };
  expect(rows.length).toBeGreaterThanOrEqual(20);
  expect(rows.length + refused.length).toBe(plans.length);
  expect(refused).toContainEqual(expect.objectContaining({ fault: expect.objectContaining({ law: 'buckling' }) }));
  for (const row of rows) expect(row).toMatchObject({ people: 20, carrier: expect.any(Object), spanM: expect.any(Number),
    powerW: expect.any(Number), downMS2: expect.any(Array), support: expect.any(Object) });
  for (const id of ['air-garden', 'shelf', 'quarry', 'rim']) {
    const { address } = proposal(id).colony;
    const proof = await ask('proof', address);
    expect(proof).toMatchObject({ ok: true, value: { left,
      alive: { moment: left - 1n, settlement: { people: 20 } }, after: { moment: late, settlement: { people: 0 } } } });
    const [, pressure, gravity] = enclosureFields;
    const sample = { address, moment: late };
    expect(value(await pressure.from(sample, take))()).toBe(value(await face.of(sample)).airPa);
    expect(value(await gravity.from(sample, take))()).toBe(value(await face.of(sample)).gravityMS2);
    expect(await ask('overlay', address)).toMatchObject({ ok: true, value: {
      origin: expect.any(Object), trace: expect.arrayContaining([expect.objectContaining({ level: 'street' })]) } });
    expect(await ask('why', address)).toMatchObject({ ok: true, value: { settlement: { reason: expect.any(String) } } });
    expect(await ask('why', address, late)).toMatchObject({ ok: true, value: { powerSource: 'Departure' } });
    expect(await plug.doctor({ address, moment: late, seed: 309, how: { peoples: 1, imagined: 0 } }, take)).toMatchObject({ state: 'late' });
    expect(value(await face.of({ address, moment: left - 1n })).power.cutAt).toBeUndefined();
  }
});

it('places the lock on the pressure wall and measures inward and outward acceleration along a paired street', async () => {
  const twin = proposal('twins'), address = twin.colony.address, moment = 2n * YEAR_STEPS;
  const face = await plug.gives.enclosures.open(withPlans([twin]));
  const drum = value(await face.of({ address, moment }));
  const radiusM = twin.base.deck.radiusM!;
  expect(value(drum.downAt!([0, 1, 0]))).toEqual([0, 0, 0]);
  expect(value(drum.downAt!([radiusM / 2, 1, 0]))[0]).toBeCloseTo(drum.gravityMS2 / 2);
  expect(value(drum.downAt!([-radiusM, 1, 0]))[0]).toBeCloseTo(-drum.gravityMS2);
  const trace = value(drum.walk!(spot));
  const [mark, wall, lock, street, door] = trace;
  expect(mark!.offsetM).toBeLessThan(wall!.offsetM);
  expect(Math.hypot(...wall!.pointM.map((x, i) => x - lock!.pointM[i]!))).toBeCloseTo(twin.base.skin.wallM);
  expect(street!.pointM).not.toEqual(door!.pointM);
  expect(value(drum.walk!(spot, 1))[4]!.pointM[1]).toBeGreaterThan(door!.pointM[1]);
  const take: Take = async name => name === 'enclosures' ? succeeded(face as Faces[typeof name]) : failed({ kind: 'off', face: name, giver: name });
  const ask = { seed: 309, how: { peoples: 1, imagined: 0 }, moment, address, take };
  expect(await plug.verbs[0]!.answer({ ...ask, args: ['down'], flags: { point: '0,1,0' } })).toEqual(succeeded({ downMS2: [0, 0, 0] }));
  for (const copy of [0, 1]) {
    expect(await plug.verbs[0]!.answer({ ...ask, args: ['walk'], flags: { cell: '1', toward: '0,0,-1', copy: String(copy) } }))
      .toMatchObject({ ok: true, value: { omegaRadS: drum.interior!.omegaRadS * (copy ? -1 : 1) } });
  }
});

it('keeps shell failure separate from a power cut and exposes the pressure of the flooding sea', async () => {
  const plan = proposal('shelf'), address = plan.colony.address;
  const breachAt = 20n * YEAR_STEPS, cutAt = breachAt - YEAR_STEPS;
  const launch = withPlans([plan]);
  const changes: Faces['changes'] = { async of() {
    const records = [
      { field: '@enclosures.seal', op: 'set', since: String(breachAt), value: 0 },
      { field: '@enclosures.power', op: 'set', since: String(cutAt), value: 0 },
    ] as import('../../../../../src/names/change/record').ChangeRecord[];
    return succeeded({ records, version: 2, state: 'two', value: () => undefined, tile: () => undefined });
  } };
  const take: Take = async name => name === 'changes' ? succeeded(changes as Faces[typeof name]) : launch(name);
  const face = await plug.gives.enclosures.open(take);
  const before = value(await face.of({ address, moment: breachAt - 1n }));
  const after = value(await face.of({ address, moment: breachAt }));
  expect(before.working).toBe(false);
  expect(before.airPa).toBeGreaterThan(0);
  expect(after.airPa).toBe(0);
  expect(after.power).toMatchObject({ breachAt, cutAt });
  expect(after.settlement?.stage).toBe('flooded');
  expect(value(after.conditions(spot))).toMatchObject({ pressurePa: plan.outside.pressurePa, oxygenShare: 0, depthM: plan.base.deck.heightM });
});

it('uses the common glass spectrum for transmission and does not extinguish a view at night', () => {
  const plan = proposal('air-garden');
  const night = value(habitatAt({ ...plan, outside: { ...plan.outside, lightWm2: 0 } }, YEAR_STEPS));
  const noon = value(habitatAt(plan, YEAR_STEPS));
  const thick = value(habitatAt({ ...plan, base: { ...plan.base, skin: { ...plan.base.skin, wallM: 0.02 } } }, YEAR_STEPS));
  expect(night.interior!.transmission).toBeCloseTo(0.9 ** 2);
  expect(noon.interior!.transmission).toBe(night.interior!.transmission);
  expect(thick.interior!.transmission).toBeLessThan(noon.interior!.transmission);
  expect(value(thick.landscape(spot)).passive.warmthTimeS).toBeGreaterThan(value(noon.landscape(spot)).passive.warmthTimeS);
});

it('stops drifting at loss of displacement and stops the dawn drive on power loss', () => {
  for (const id of ['current-raft', 'air-garden', 'stride']) {
    const plan = proposal(id);
    const abandoned = value(habitatAt(plan, late)).settlement!;
    const again = value(habitatAt(plan, late + YEAR_STEPS)).settlement!;
    expect(again.location.positionM).toEqual(abandoned.location.positionM);
    expect(again.location.velocityMS.every(speed => speed === 0)).toBe(true);
    if (id === 'current-raft') {
      expect(again.stage).toBe('sunk');
      expect(again.location.heightM).toBe(plan.outside.heightM - plan.outside.sea!.depthM);
      const storm = { ...plan, outside: { ...plan.outside, sea: { ...plan.outside.sea!, waveM: 7 } } };
      expect(value(habitatAt(storm, late)).settlement!.location.direction).not.toEqual(again.location.direction);
    } else expect(again.location.direction).toEqual(value(habitatAt(plan, left)).settlement!.location.direction);
  }
});

it('keeps imagined settlements off by default even when a work offers a complete plan', async () => {
  const plan = proposal('grove');
  const take = withPlans([plan]);
  const asked = { address: plan.colony.address, moment: YEAR_STEPS };
  const normal = await plug.gives.enclosures.open(take);
  expect(await normal.of(asked)).toMatchObject({ ok: false, error: { kind: 'off' } });
  const imagined = await plug.gives.enclosures.open(take, { seed: 309, how: { imagined: 1, peoples: 1 } });
  expect(value(await imagined.of(asked)).settlement?.grown).toBe('oak timber');
});
