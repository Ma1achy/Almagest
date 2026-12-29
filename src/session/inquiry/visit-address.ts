import type { BareSession } from '../index';
import { placeKey } from '../../universe/address/place-key';

export function addressOfVisit(session: BareSession): string | null {
  const galaxy = session.flat?.answer?.reading.eye?.address;
  if (!galaxy) return null;
  const star = session.travel?.stars.star?.in;
  return placeKey({ galaxy, star, body: star ? session.travel?.target || undefined : undefined });
}

