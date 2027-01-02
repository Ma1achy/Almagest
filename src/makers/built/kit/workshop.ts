import { failed, succeeded, type Fault, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';

interface Offer {
  readonly id: string;
  readonly since: Moment;
}

interface Cost {
  readonly massKg: number;
  readonly inputW: number;
}

export function workshop<T extends Offer, Built extends Cost, E extends Fault>(
  offers: readonly T[], built: Moment, fit: (offer: T) => Result<Built, E>,
): Result<
  { readonly assembly: Built; readonly offer: string; readonly rejected: { offer: string; reason: E }[] },
  { readonly kind: 'no-workshop' } | { readonly kind: 'no-working-assembly'; readonly rejected: { offer: string; reason: E }[] }
> {
  const available = offers.filter(offer => offer.since <= built).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  if (!available.length) return failed({ kind: 'no-workshop' });
  const rejected: { offer: string; reason: E }[] = [];
  let best: { offer: string; assembly: Built } | undefined;
  for (const offer of available) {
    const made = fit(offer);
    if (!made.ok) {
      rejected.push({ offer: offer.id, reason: made.error });
      continue;
    }
    if (!best || made.value.inputW < best.assembly.inputW ||
      made.value.inputW === best.assembly.inputW && made.value.massKg < best.assembly.massKg)
      best = { assembly: made.value, offer: offer.id };
  }
  return best ? succeeded({ ...best, rejected }) : failed({ kind: 'no-working-assembly', rejected });
}
