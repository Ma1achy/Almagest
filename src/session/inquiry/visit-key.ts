import type { BareSession } from '../index';
import { placeKey } from '../../universe/address/place-key';

export function addressOfVisit(session: BareSession): string | null {
  const design = session.travel?.stars.focus.design;
  if (design) {
    const body = session.travel?.target || undefined;
    return placeKey({ galaxy: design.scene.frame.parent!.id, star: design.scene.of, body });
  }
  const galaxy = session.flat?.answer?.reading.eye?.address;
  if (!galaxy) return null;
  const star = session.travel?.stars.star?.in;
  return placeKey({ galaxy, star, body: star ? session.travel?.target || undefined : undefined });
}
