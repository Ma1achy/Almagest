import { failed, succeeded } from '../../../core/result';
import type { CargoTrip, FreightDispatch, SpaceTerminal, SpaceTimetable, Works } from '../../../makers/built/space-works/gives';
import type { Answer, Face, PlaceAsked, Take } from '../../../universe/address/faces';
import { holds, placeKey, placeParts, type PlaceKey } from '../../../universe/address/place-key';
import { validMoment, type Moment } from '../../../universe/time/clock';
import { atPlace } from '../../run/fields/addressed';

interface Boundary { readonly works: Works; readonly terminal: SpaceTerminal; readonly body: PlaceKey }

async function boundary(take: Take, address: PlaceKey, moment: Moment): Promise<Answer<Boundary>> {
  const place = placeParts(address);
  if (!place.ok || !place.value.star || !place.value.thing || placeKey(place.value) !== address) {
    return failed({ kind: 'nothing-there', address, what: 'an addressed freight terminal' });
  }
  const { galaxy, star } = place.value;
  const works = await atPlace(take, 'works', { address, moment });
  if (!works.ok) return works;
  const terminal = works.value.terminals.find(terminal => terminal.address === address && terminal.working);
  if (!terminal) return failed({ kind: 'nothing-there', address, what: 'an operating freight terminal at this date' });
  return succeeded({ works: works.value, terminal, body: placeKey({ galaxy, star, body: terminal.bodyId }) });
}

async function trip(take: Take, dispatch: FreightDispatch, moment: Moment): Promise<Answer<CargoTrip>> {
  const { from, to, notBefore, returnAt, freightKg, returnFreightKg } = dispatch;
  const yard = await boundary(take, from, notBefore);
  if (!yard.ok) return yard;
  const port = await boundary(take, to, returnAt);
  if (!port.ok) return port;
  if (yard.value.terminal.kind !== 'yard' || port.value.terminal.kind === 'yard') {
    return failed({ kind: 'outside-law', law: 'space freight', says: 'Dispatch from a yard to a port or dock.' });
  }

  const voyage = await yard.value.works.roundTrip({
    from: yard.value.body, to: port.value.body, payloadKg: Math.max(freightKg, returnFreightKg), crew: 0,
  }, returnAt);
  if (!voyage.ok) return voyage;
  const { outbound, inbound } = voyage.value;
  const arrival = await boundary(take, to, outbound.arrival.moment);
  if (!arrival.ok) return arrival;
  const returned = await boundary(take, from, inbound.arrival.moment);
  if (!returned.ok) return returned;
  const leg = [outbound, inbound].find(leg => leg.departure.moment <= moment && moment < leg.arrival.moment);
  const position = leg ? leg.at(moment) : failed({ kind: 'part-not-in-yet', what: 'the ship position during launch, docking or berthing' });
  return succeeded({ dispatch, itinerary: voyage.value, moment, position,
    terminalApproaches: failed({ kind: 'part-not-in-yet', what: 'launch and rendezvous at the addressed terminals' }) });
}

export function openSpaceTimetable(take: Take): Face<SpaceTimetable> {
  return { async of(asked: PlaceAsked): Promise<Answer<SpaceTimetable>> {
    const scope = placeParts(asked.address);
    if (!scope.ok || !scope.value.star || !scope.value.body) {
      return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for the freight timetable' });
    }
    const { galaxy, star, body } = scope.value;
    const depot = placeKey({ galaxy, star, body });
    const networks = await atPlace(take, 'networks', { ...asked, address: depot });
    if (!networks.ok) return networks;
    const freight = networks.value.spaceFreight?.();
    if (freight === undefined) return failed({ kind: 'part-not-in-yet', what: 'space freight dispatches from traffic and cargo' });
    if (!freight.ok) return freight;
    const dispatches = new Map<PlaceKey, FreightDispatch>();
    for (const dispatch of freight.value) {
      const { address, notBefore, returnAt, freightKg, returnFreightKg } = dispatch;
      const place = placeParts(address);
      if (!place.ok || !place.value.thing || placeKey(place.value) !== address || !holds(depot, address) || dispatches.has(address)) {
        return failed({ kind: 'outside-law', law: 'space freight', says: 'Give each dispatch a unique address on the freight world.' });
      }
      if (!validMoment(String(notBefore)) || !validMoment(String(returnAt)) || returnAt <= notBefore ||
          !(freightKg > 0 && Number.isFinite(freightKg) && returnFreightKg >= 0 && Number.isFinite(returnFreightKg))) {
        return failed({ kind: 'outside-law', law: 'space freight', says: 'Give ordered departure dates and finite cargo in kilograms.' });
      }
      dispatches.set(address, dispatch);
    }
    const ordered = [...dispatches.values()].sort((a, b) => a.notBefore < b.notBefore ? -1 : a.notBefore > b.notBefore ? 1
      : a.address < b.address ? -1 : a.address > b.address ? 1 : 0);
    return succeeded({
      dispatches: ordered,
      async trip(address): Promise<Answer<CargoTrip>> {
        const dispatch = dispatches.get(address);
        return dispatch ? trip(take, dispatch, asked.moment) : failed({ kind: 'nothing-there', address, what: 'a freight dispatch' });
      },
    });
  } };
}
