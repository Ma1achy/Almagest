import { atPlace } from '../../engine/run/fields/addressed';
import type { BareSession } from '../../session/index';
import { plugs } from '../../session/plug/cards';
import { giverOf } from '../../session/plug/register';
import { FlightContact } from './walking-contact';

export function contactForFlight(session: BareSession): FlightContact | undefined {
  const contact = giverOf(plugs, 'contact');
  if (!contact || !giverOf(plugs, 'ground') || !giverOf(plugs, 'waters') || !giverOf(plugs, 'changes')) return undefined;
  return new FlightContact(async ask => {
    const faces = await session.faces();
    return atPlace(faces.take(contact), 'contact', ask);
  }, () => session.changes);
}
