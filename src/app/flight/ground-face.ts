import { work } from '../../engine/run/jobs';
import { openContact } from '../../engine/simulate/solid/face';
import { waterUnderfoot } from '../../engine/simulate/solid/underfoot';
import type { BareSession } from '../../session/index';
import { plugs } from '../../session/plug/cards';
import { giverOf } from '../../session/plug/register';
import { FlightContact } from './walking-contact';

export function contactForFlight(session: BareSession): FlightContact | undefined {
  const contact = giverOf(plugs, 'contact');
  if (!contact || !giverOf(plugs, 'ground') || !giverOf(plugs, 'waters') || !giverOf(plugs, 'changes')) return undefined;
  const opened = new WeakMap<object, ReturnType<typeof openContact>>();
  return new FlightContact(async ask => {
    const faces = await session.faces();
    let face = opened.get(faces);
    if (!face) {
      face = openContact(faces.take(contact), waterUnderfoot(work, faces.universe));
      opened.set(faces, face);
    }
    return (await face).of(ask);
  }, () => session.changes);
}
