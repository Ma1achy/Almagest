import { seedOf } from '../../core/random/universe';
import { atPlace } from '../../engine/run/fields/addressed';
import type { BareSession } from '../../session/index';
import { plugs } from '../../session/plug/cards';
import { facesFor } from '../../session/plug/faces';
import { giverOf } from '../../session/plug/register';
import type { Take } from '../../universe/address/faces';
import { commonIn } from '../../universe/common';
import { FlightContact } from './walking-contact';

export function contactForFlight(session: BareSession): FlightContact | undefined {
  const contact = giverOf(plugs, 'contact');
  if (!contact || !giverOf(plugs, 'ground') || !giverOf(plugs, 'waters') || !giverOf(plugs, 'changes')) return undefined;
  let take: Take, key = '';
  return new FlightContact(ask => {
    const universe = { seed: seedOf(session.obs), how: commonIn(session.obs) };
    const wanted = JSON.stringify(universe);
    if (wanted !== key) { take = facesFor(plugs, universe)(contact); key = wanted; }
    return atPlace(take, 'contact', ask);
  });
}
