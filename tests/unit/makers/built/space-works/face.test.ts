import { expect, it, vi } from 'vitest';
import { lightSpeedMS, parsecM } from '../../../../../src/core/physics/constants';
import { failed, succeeded } from '../../../../../src/core/result';
import type { Face, Faces, Take } from '../../../../../src/universe/address/faces';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import type { SystemAtMoment } from '../../../../../src/universe/births/types';
import type { Peoples } from '../../../../../src/makers/built/settlements/gives';
import { momentAfterYears } from '../../../../../src/makers/built/space-works/units';
import { steps } from '../../../../../src/universe/time/clock';
import plug from '../../../../../src/makers/built/space-works/plug';
import { peopleOf, sunlikeSystem } from './home';

const location = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as const };
const address = placeKey(location);
const { system, home } = sunlikeSystem(309);
const homeAddress = placeKey({ ...location, body: home.id });
const record = { ...peopleOf(system, home), bodyAddress: homeAddress };
const moment = momentAfterYears(record.originMoment, record.plan.steps.stars.firstReachedYears! + 300);
const how = { peoples: 1, imagined: 0 };
const universe = { seed: 101, how };

function takeFrom(faces: Partial<Faces>): Take {
  return async name => {
    const face = faces[name];
    return face ? succeeded(face) : failed({ kind: 'not-in-yet', face: name, asker: plug.id });
  };
}

const births: Face<SystemAtMoment> = {
  async of(asked) {
    expect(asked).toEqual({ address, moment });
    return succeeded({ address, moment, system } as SystemAtMoment);
  },
};

const peoples: Face<Peoples> = {
  async of(asked) {
    expect(asked.moment).toBe(moment);
    return asked.address === homeAddress
      ? succeeded({ people: record, sites: () => succeeded([]) })
      : failed({ kind: 'nothing-there', address: asked.address, what: 'peoples' });
  },
};

it('opens a dated system through its faces and gives addresses for named works', async () => {
  const take = takeFrom({ births, peoples });
  const works = await plug.gives.works.open(take, universe);
  const answer = await works.of({ address: homeAddress, moment });
  expect(answer.ok && answer.value.systemAddress).toBe(address);
  expect(answer.ok && answer.value.stations.length).toBeGreaterThan(0);
  if (!answer.ok) return;
  const station = answer.value.stations[0]!;
  expect(placeParts(station.record.address)).toEqual(succeeded({ ...location, body: home.id, thing: station.record.id }));
  const summary = await plug.verbs[0]!.answer({ address, moment, take: takeFrom({ works }), args: [], flags: {}, ...universe });
  expect(summary).toMatchObject({ ok: true, value: { action: 'summary', data: { present: true, systemAddress: address } } });
  const { terminals, groundSlots } = answer.value;
  for (const kind of ['yard', 'port', 'dock']) {
    expect(terminals.some(terminal => terminal.kind === kind)).toBe(true);
  }
  expect(new Set(terminals.map(terminal => terminal.address)).size).toBe(terminals.length);
  expect(terminals.filter(terminal => terminal.site === 'surface').map(terminal => terminal.address))
    .toEqual(groundSlots.filter(slot => slot.kind === 'yard' || slot.kind === 'pad').map(slot => slot.address));
});

it('keeps a missing provider visible and does no work when peoples are off', async () => {
  const take = takeFrom({ births });
  const works = await plug.gives.works.open(take, universe);
  expect(await works.of({ address, moment })).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'peoples' } });
  const off = await plug.gives.works.open(takeFrom({}), { ...universe, how: { peoples: 0, imagined: 0 } });
  expect(await off.of({ address, moment })).toEqual(failed({ kind: 'off', face: 'works', giver: 'space-works' }));
});

it('mounts the works of each opened star under the shared star tree', async () => {
  const { systemAnchor } = await import('../../../../../src/session/star-systems/placement');
  const { universeFrame, positionAt } = await import('../../../../../src/core/physics/frames/coordinates');
  const frame = universeFrame();

  const eye = { time: moment, at: positionAt(frame, [0, 0, 0]), frames: { scene: frame } } as import('../../../../../src/engine/render/level/world').Eye;
  const second = placeKey({ ...location, star: [8, 12, 3, 0, 18] });
  const born: typeof births = { of: async asked => succeeded({ ...asked, system } as SystemAtMoment) };
  const taken = takeFrom({ births: born, peoples });
  const works = await plug.gives.works.open(taken, universe);
  const wake = vi.fn();
  expect(plug.world?.under).toEqual(['stars']);
  const mounted = await plug.world?.open({ ...universe, take: takeFrom({ works }), wake, cause: () => 0 });
  expect(mounted?.roots).toEqual(['space-works/system']);
  const level = mounted?.levels({} as import('../../../../../src/engine/render/level/open-world').WorldAsk)['space-works/system'];
  const parent = (address: string) => ({
    address, materialize: () => ({ scene: { frame: systemAnchor(frame, [0, 0, 0], address) } }),
  });
  expect([...level!.here(parent(address), eye)]).toEqual([]);
  expect([...level!.here(parent(second), eye)]).toEqual([]);
  await vi.waitFor(() => expect(wake).toHaveBeenCalledTimes(2));
  expect([...level!.here(parent(address), eye)]).toHaveLength(1);
  expect([...level!.here(parent(second), eye)]).toHaveLength(0);
  expect(mounted?.late).toEqual([]);
});

it('exposes the dated light measurement through the same bare card', async () => {
  const works = await plug.gives.works.open(takeFrom({ births, peoples }), universe);
  const star = system.bodies.find(body => body.kind === 'star')!;
  const ask = { ...universe, address, moment, take: takeFrom({ works }), args: ['light', star.id], flags: { distance: String(parsecM), band: 'mid-ir' } };
  const measured = await plug.verbs[0]!.answer(ask);
  expect(measured).toMatchObject({ ok: true, value: { starId: star.id, emittedMoment: moment, band: 'mid-ir' } });
  expect(await plug.verbs[0]!.answer({ ...ask, flags: { distance: '0' } })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});

it('reads the emitted swarm state at the delay to the receiving catalogue star', async () => {
  const works = await plug.gives.works.open(takeFrom({ births, peoples }), universe);
  const star = system.bodies.find(body => body.kind === 'star')!;
  const observerPlace = [8, 12, 3, 0, 18] as const;
  const observer = placeKey({ ...location, star: observerPlace });
  const observedMoment = moment + steps(parsecM / lightSpeedMS);
  const ages: Faces['ages'] = {
    async of(asked) {
      expect(asked.moment).toBe(observedMoment);
      const observing = asked.address === observer;
      return succeeded({ phase: 'living', stage: 'main sequence', ageGyr: 4.6, born: 0n, changes: [],
        catalogue: { address: asked.address, place: observing ? observerPlace : location.star, atPc: [observing ? 1 : 0, 0, 0],
          massSun: 1, ageGyr: 4.6, ironDex: 0, lightLsunR: 1 } });
    },
  };
  const measurement = await plug.verbs[0]!.answer({ ...universe, address, moment: observedMoment,
    take: takeFrom({ works, ages }), args: ['light', star.id], flags: { observer, band: 'mid-ir' } });
  expect(measurement).toMatchObject({ ok: true, value: { observer, observedMoment, emittedMoment: moment, distanceM: parsecM,
    thermalWm2: expect.any(Number), interceptedStarlightWm2: expect.any(Number) } });
});

it('samples a dated works field and reports a refusal in doctor', async () => {
  const works = await plug.gives.works.open(takeFrom({ births, peoples }), universe);
  const asked = { address, moment };
  const fields = await plug.fields.open();
  const field = fields.find(row => row.id === 'system.peopleWasteHeat')!;
  const sample = await field.from?.(asked, takeFrom({ works }));
  expect(sample?.ok && sample.value({} as Parameters<typeof sample.value>[0])).toBeGreaterThan(0);
  const doctor = await plug.doctor({ ...universe, ...asked }, takeFrom({}));
  expect(doctor).toMatchObject({ state: 'late', says: 'works is not in yet' });
  const freight = await plug.doctor({ ...universe, ...asked, address: homeAddress }, takeFrom({ works }));
  expect(freight).toMatchObject({ state: 'late', says: 'space-timetable is not in yet', next: 'space-works timetable' });
});

it('sizes a people’s carrier from the real dated journey and gives both ends of the leg', async () => {
  const { journeyFace } = await import('../../../../../src/journey/ship/face');
  const born: typeof births = { of: async () => succeeded({ address, moment, system } as SystemAtMoment) };
  const journeys = journeyFace(takeFrom({ births: born }), false);
  const works = await plug.gives.works.open(takeFrom({ births, peoples, journeys }), universe);
  const destination = placeKey({ ...location, body: 'grey-moon' });
  const ask = { ...universe, address: homeAddress, moment, take: takeFrom({ works }), args: ['flight', destination], flags: { payload: '1000', crew: '0' } };
  const answer = await plug.verbs[0]!.answer(ask);
  expect(answer).toMatchObject({ ok: true, value: { from: homeAddress, to: destination, payloadKg: 1000 } });
  if (!answer.ok) return;
  const flight = answer.value as import('../../../../../src/makers/built/space-works/ship').ShipFlight;
  const load = await plug.verbs[0]!.answer({ ...ask, flags: { ...ask.flags, payload: '2000' } });
  expect(load.ok && (load.value as typeof flight).budget.startMassKg).toBeGreaterThan(flight.budget.startMassKg);
  expect(flight.departure.moment).toBeLessThan(flight.arrival.moment);
  expect(flight.departure.positionM).not.toEqual(flight.arrival.positionM);
  expect(flight.burnDeltaVMs).toBeGreaterThan(0);
  expect(flight.budget.propellantMassKg).toBeGreaterThan(0);
  expect(flight.exhaustEnergyJ).toBeCloseTo(flight.budget.propellantMassKg * flight.budget.exhaustVelocityMs ** 2 / 2);
  const { findDriveSpec } = await import('../../../../../src/makers/built/space-works/design/propulsion/drives');
  expect(findDriveSpec(flight.budget.driveId).energySource).toBe('propellant');
  expect(flight.design.author).toBe('grown');
  expect(flight.material.requiredAtoms.every(atom => system.spec.elements![atom] > 0)).toBe(true);
  const yard = placeKey({ ...location, body: home.id, thing: 'yard' });
  const port = placeKey({ ...location, body: 'grey-moon', thing: 'port' });
  expect(await plug.verbs[0]!.answer({ ...ask, address: yard, args: ['flight', port] })).toMatchObject({
    ok: false, error: { kind: 'part-not-in-yet', what: 'a chosen launch, touchdown or docking point' },
  });
});
