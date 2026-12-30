import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { journeyFace } from '../../../../../src/journey/ship/face';
import type { Networks } from '../../../../../src/makers/built/networks/gives';
import type { FreightDispatch } from '../../../../../src/makers/built/space-works/gives';
import plug from '../../../../../src/makers/built/space-works/plug';
import { momentAfterYears } from '../../../../../src/makers/built/space-works/units';
import type { Peoples } from '../../../../../src/makers/built/settlements/gives';
import type { Face, Faces, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import type { SystemAtMoment } from '../../../../../src/universe/births/types';
import { peopleOf, sunlikeSystem } from './home';

const location = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as const };
const starAddress = placeKey(location);
const { system, home, moon } = sunlikeSystem(309);
const homeAddress = placeKey({ ...location, body: home.id });
const record = { ...peopleOf(system, home), bodyAddress: homeAddress };
const notBefore = momentAfterYears(record.originMoment, record.plan.steps.stars.firstReachedYears! + 300);
const universe = { seed: 101, how: { peoples: 1, imagined: 0 } };

function takeFrom(faces: Partial<Faces>): Take {
  return async name => {
    const face = faces[name];
    return face ? succeeded(face) : failed({ kind: 'not-in-yet', face: name, asker: 'timetable test' });
  };
}

const births: Face<SystemAtMoment> = {
  async of({ moment }) { return succeeded({ address: starAddress, moment, system } as SystemAtMoment); },
};
const peoples: Face<Peoples> = {
  async of({ address }) {
    return address === homeAddress ? succeeded({ people: record, sites: () => succeeded([]) })
      : failed({ kind: 'nothing-there', address, what: 'peoples' });
  },
};

async function setUp(freight?: readonly FreightDispatch[]) {
  const journeys = journeyFace(takeFrom({ births }), false);
  const works = await plug.gives.works.open(takeFrom({ births, peoples, journeys }), universe);
  const networks: Face<Networks> = {
    async of() {
      return succeeded({
        nets: () => succeeded([]),
        flow: address => failed({ kind: 'nothing-there', address, what: 'network' }),
        ...freight && { spaceFreight: () => succeeded(freight) },
      });
    },
  };
  const timetable = await plug.gives['space-timetable'].open(takeFrom({ works, networks, journeys }));
  return { timetable, works };
}

it('follows the same scheduled carrier in both directions when queried out of date order', async () => {
  const { works } = await setUp();
  const planned = await works.of({ address: homeAddress, moment: notBefore });
  if (!planned.ok) throw new Error(planned.error.kind);
  const yard = planned.value.terminals.find(terminal => terminal.kind === 'yard' && terminal.site === 'surface' && terminal.working)!;
  const port = planned.value.terminals.find(terminal => terminal.kind === 'dock' && terminal.bodyId === moon.id && terminal.working)!;
  const dispatch = {
    address: placeKey({ ...location, body: home.id, thing: 'cargo-1' }), from: yard.address, to: port.address,
    notBefore, returnAt: momentAfterYears(notBefore, 0.25), freightKg: 1000, returnFreightKg: 100,
  };
  const { timetable } = await setUp([dispatch]);
  async function trip(moment: bigint) {
    const found = await timetable.of({ address: homeAddress, moment });
    if (!found.ok) throw new Error(JSON.stringify(found.error));
    const cargo = await found.value.trip(dispatch.address);
    if (!cargo.ok) throw new Error(JSON.stringify(cargo.error));
    return cargo.value;
  }
  const first = await trip(notBefore);
  const { carrier, outbound, inbound } = first.itinerary;
  expect(outbound.from.bodyId).toBe(home.id);
  expect(inbound.from.bodyId).toBe(moon.id);
  expect(inbound.toBodyId).toBe(home.id);
  expect(outbound.arrival.moment).toBeLessThan(inbound.departure.moment);
  expect(carrier.payloadKg).toBe(dispatch.freightKg);
  expect(carrier.burnDeltaVMs).toBe(outbound.burnDeltaVMs + inbound.burnDeltaVMs);
  const halfwayBack = (inbound.departure.moment + inbound.arrival.moment) / 2n;
  const halfwayOut = (outbound.departure.moment + outbound.arrival.moment) / 2n;
  const back = await trip(halfwayBack);
  const out = await trip(halfwayOut);
  expect(out.position).toMatchObject({ ok: true, value: { moment: halfwayOut } });
  expect(back.position).toMatchObject({ ok: true, value: { moment: halfwayBack } });
  expect(back.itinerary.carrier.design).toEqual(out.itinerary.carrier.design);
  expect((await trip(halfwayBack)).position).toEqual(back.position);
});

it('names an unavailable dispatch source and rejects a duplicate cargo address', async () => {
  const asked = { address: homeAddress, moment: notBefore };
  const { timetable } = await setUp();
  expect(await timetable.of(asked)).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  const dispatch = { address: placeKey({ ...location, body: home.id, thing: 'cargo-1' }), from: homeAddress, to: homeAddress,
    notBefore, returnAt: momentAfterYears(notBefore, 1), freightKg: 1000, returnFreightKg: 0 };
  const duplicate = await setUp([dispatch, dispatch]);
  expect(await duplicate.timetable.of(asked)).toMatchObject({ ok: false, error: { kind: 'outside-law', law: 'space freight' } });
});
