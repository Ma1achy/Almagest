import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { arrivalYears, buildCivilisationFromRecord, deriveWorldPeople, evaluateCivilisationAt, expeditionSites, LANDING_HEADS, lightTravelTicksForPc, momentAtElapsedYears, settleYears, starFromPeoples, type Polity } from '../../../../../src/makers/built/settlements';
import plugin from '../../../../../src/makers/built/settlements/plug';
import { galaxySeed, type StarPlace } from '../../../../../src/universe/address';
import type { FaceName, PlaceAsked, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { catalogueAddress } from '../../../../../src/universe/catalogue/address';
import { NONE } from '../../../../../src/universe/common';
import { EARTH } from '../../../makers/built/settlements/civilisation-worlds';
import { LAND } from './land';

const galaxy = '10/273/448/247/0', how = { ...NONE, peoples: 1 }, seed = 101;
const host = { seed, how };
const mother: StarPlace = [8, 12, 3, 0, 17], daughter: StarPlace = [8, 12, 3, 0, 18];
const motherKey = placeKey({ galaxy, star: mother }), daughterKey = placeKey({ galaxy, star: daughter });
const body = { id: 'A1', kind: 'planet', make: 'rock' };
const catalogue = catalogueAddress(galaxy);
if (!catalogue.ok) throw new Error('Need a catalogue galaxy');

it('uses the star tree and a dated native record to claim a reachable star after its fleet could arrive', async () => {
  const time = momentAtElapsedYears(0n, 1e6);
  const origins = expeditionSites(galaxySeed(seed, catalogue.value), how, [0, 0, 0], time);
  const launch = origins.find(origin => origin.born < time && origin.born > momentAtElapsedYears(time, -3000)) ?? origins.at(-1)!;
  const motherAt = launch.at;
  const daughterAt: [number, number, number] = [motherAt[0] + 1, motherAt[1], motherAt[2]];
  const before = momentAtElapsedYears(launch.born, -1);
  const after = momentAtElapsedYears(launch.born, 2000);
  const originMoment = momentAtElapsedYears(launch.born, -100000);
  const derived = deriveWorldPeople({ ...EARTH, bodyAddress: placeKey({ galaxy, star: mother, body: body.id }) }, { peoplesRarity: 1 }, {
    originMoment, forcePresent: true, development: { choosesToStay: false },
  })!;
  const record = { ...derived, fall: { years: 120000, cause: 'test collapse' } };
  expect(record.plan.steps.stars.firstReachedYears).toBeLessThan(100000);
  const home = { address: motherKey, place: mother, atPc: motherAt };
  const target = { address: daughterKey, place: daughter, atPc: daughterAt };
  const native = vi.fn(async ({ address }: PlaceAsked) => address.startsWith(motherKey) ? succeeded(record)
    : failed({ kind: 'nothing-there', address, what: 'native peoples' }));
  const near = vi.fn((atPc: readonly number[]) => atPc.every((coord, i) => coord === launch.at[i]) ? [home] : []);
  const tree = { branches: { star: () => succeeded(target) }, near };
  let face: Awaited<ReturnType<typeof plugin.gives.civilisations.open>>;
  const take = vi.fn(async (name: FaceName) => {
    switch (name) {
      case 'star-tree': return succeeded({ of: async () => succeeded(tree) });
      case 'ages': return succeeded({ of: async ({ address }: PlaceAsked) => succeeded({ system: { system: {
        bodies: address.startsWith(motherKey) ? [body] : [],
      } } }) });
      case 'native-peoples': return succeeded({ of: native });
      case 'civilisations': return succeeded(face);
      default: return failed({ kind: 'not-in-yet', face: name, asker: 'fixture' });
    }
  }) as unknown as Take;
  face = await plugin.gives.civilisations.open(take, host);
  expect(await face.of({ address: daughterKey, moment: before })).toMatchObject({ ok: true, value: { status: 'nobody' } });
  expect(await face.of({ address: daughterKey, moment: after })).toMatchObject({
    ok: true, value: { status: 'colony', holder: { polity: { record } } },
  });
  expect(native).toHaveBeenCalledWith({ address: record.bodyAddress, moment: after });
  const seen = await plugin.verbs[1]!.answer({
    ...host, take, address: daughterKey, moment: after, args: [], flags: { from: motherAt.join(',') },
  });
  expect(seen).toMatchObject({
    ok: true, value: { status: 'colony', holder: motherKey, moment: String(after - lightTravelTicksForPc(1)) },
  });
});

it('builds colony towns from the original dated record', () => {
  const origin = momentAtElapsedYears(0n, 5000);
  const cause = { ...EARTH, bodyAddress: placeKey({ galaxy, star: daughter, body: body.id }) };
  const recorded = deriveWorldPeople(cause, { peoplesRarity: 1 }, { originMoment: origin, origin: 'arrived', forcePresent: true });
  expect(recorded).toMatchObject({ originMoment: origin, origin: 'arrived' });
  expect(evaluateCivilisationAt(recorded!, origin).populationCount).toBe(LANDING_HEADS);
  const world = buildCivilisationFromRecord(recorded!, momentAtElapsedYears(origin, 2000), undefined, { ...LAND, regionCount: 1, gridSize: 24 });
  expect(world.record).toBe(recorded);
  const starts = recorded!.plan.pieces.map(piece => piece.from);
  expect(starts).toEqual([...starts].sort((a, b) => a - b));
  expect(world.snapshot.populationCount).toBeGreaterThanOrEqual(LANDING_HEADS);
  expect(world.snapshot.moment).toBe(momentAtElapsedYears(origin, 2000));
  expect(world.snapshot.alive, world.snapshot.reasons.join('\n')).toBe(true);
  expect(world.snapshot.populationCount, world.snapshot.reasons.join('\n')).toBeGreaterThan(0);
  expect(world.regions.flatMap(region => region.settlements.sites).length, world.snapshot.reasons.join('\n')).toBeGreaterThan(0);
});

it('keeps a self-sustaining colony independent when its mother people falls', () => {
  const home = { address: motherKey, atPc: [0, 0, 0] as const, worlds: [EARTH] };
  const domestic = deriveWorldPeople(EARTH, { peoplesRarity: 1 }, {
    originMoment: 0n, forcePresent: true, development: { choosesToStay: false },
  })!;
  const target = { address: daughterKey, atPc: [1, 0, 0] as const, worlds: [{ ...EARTH, bodyAddress: daughterKey + '>A1' }] };
  const polity: Polity = { home, seed: domestic.peopleSeed, record: domestic };
  const arrivedYears = arrivalYears(polity, target.atPc);
  expect(arrivedYears).not.toBeNull();
  const fallYear = arrivedYears! + settleYears(domestic.baseRecord.demography.generationYears) + 100;
  const mother = { ...polity, record: { ...domestic, fall: { years: fallYear, cause: 'test collapse' } } };
  const ask = (year: number) => starFromPeoples(target, momentAtElapsedYears(0n, year), [mother], [], { beginnings: 1, starsAsked: 2 });
  const before = ask(fallYear - 1), after = ask(fallYear + 1);
  expect(before).toMatchObject({ status: 'colony', record: { origin: 'arrived' } });
  expect(after).toMatchObject({ status: 'their own', record: before.record, snapshot: { alive: true }, holder: null });
});

it('compares borders and dated agreements between the peoples actually holding two stars', async () => {
  const now = momentAtElapsedYears(0n, 6000);
  const signedAt = momentAtElapsedYears(0n, 5900);
  const declaredAt = momentAtElapsedYears(0n, 6100);
  const places = [
    { address: motherKey, atPc: [0, 0, 0] as const, worlds: [EARTH] },
    { address: daughterKey, atPc: [1, 0, 0] as const, worlds: [EARTH] },
  ];
  const own = deriveWorldPeople(EARTH, { peoplesRarity: 1 }, { originMoment: 0n, forcePresent: true })!;
  const treaty = (other: string) => ({ field: '@settlements.treatyWith', value: other, since: String(signedAt) });
  const take = (async (face: FaceName) => {
    if (face === 'civilisations') return succeeded({ of: async ({ address, moment }: PlaceAsked) => {
      const star = places.find(place => place.address === address)!;
      return succeeded(starFromPeoples(star, moment, [], [own], { beginnings: 0, starsAsked: 1 }));
    } });
    if (face === 'changes') return succeeded({ of: async ({ address }: PlaceAsked) => succeeded({
      records: address === motherKey ? [treaty(daughterKey), { field: '@settlements.atWarWith', value: daughterKey, since: String(declaredAt) }]
        : [treaty(motherKey)],
    }) });
    return failed({ kind: 'not-in-yet', face, asker: 'fixture' });
  }) as Take;
  const ask = (moment: bigint) => plugin.verbs[1].answer({ ...host, take, moment, address: motherKey, args: ['relation', daughterKey], flags: {} });
  expect(await ask(now)).toMatchObject({ ok: true, value: { holders: [motherKey, daughterKey], territory: 'different peoples', treaty: 'signed by both', war: 'none recorded' } });
  expect(await ask(declaredAt)).toMatchObject({ ok: true, value: { war: 'declared' } });
  expect(await ask(signedAt - 1n)).toMatchObject({ ok: true, value: { treaty: 'none recorded', war: 'none recorded' } });
});
