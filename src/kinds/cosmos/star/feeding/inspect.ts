import { failed, succeeded, unhandled, type Result } from '../../../../core/result';
import type { AnswerFault, Take } from '../../../../universe/address/faces';
import { feedingReadings } from '../../../../universe/systems/stars/feeding/reading';
import { isPair, PAIRS, pairSystem } from '../../../../universe/systems/stars/feeding/record';
import type { StarSystem } from '../../../../universe/systems/record';
import { read, type Moment } from '../../../../universe/time/clock';

interface FeedingAsk {
  readonly args: readonly string[];
  readonly address: string | null;
  readonly moment: Moment;
  readonly seed: number;
  readonly take: Take;
}
type FeedingVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export async function inspectFeeding(ask: FeedingAsk): Promise<Result<unknown, FeedingVerbFault>> {
  const [action, target] = ask.args;
  if (action === 'kept') {
    if (!isPair(target)) return failed({ kind: 'usage', say: 'Choose one of these feeding pairs: ' + Object.keys(PAIRS).join(', ') });
    const { eater, giver } = PAIRS[target];
    return atPair(pairSystem({ seed: ask.seed, mass: eater.mass + giver.mass, age: 0, metals: 0, compact: target }), ask, target);
  }
  const address = target ?? ask.address;
  if (!address) return failed({ kind: 'usage', say: 'Give a star address or use go star' });
  const ages = await ask.take('ages');
  if (!ages.ok) return ages;
  const dated = await ages.value.of({ address, moment: ask.moment });
  if (!dated.ok) return dated;
  if (!dated.value.system) return failed({ kind: 'nothing-there', address, what: 'a dated star system' });
  return atPair(dated.value.system.system, ask, address);
}

function atPair(system: StarSystem, ask: FeedingAsk, address: string): Result<unknown, FeedingVerbFault> {
  const clock = read(system.spec.since ?? '0');
  if (!clock.ok) return failed({ kind: 'outside-law', law: 'feeding pair clock', says: clock.error.message });
  const found = feedingReadings(system, ask.moment, clock.value);
  if (found.ok) return succeeded({ address, moment: ask.moment, pairs: found.value });
  const { error } = found;
  switch (error.kind) {
    case 'missing-eater': return failed({ kind: 'nothing-there', address, what: 'the star receiving gas from ' + error.giver });
    case 'missing-orbit': return failed({ kind: 'part-not-in-yet', what: `the orbit of ${error.giver} and ${error.eater} at ${address}` });
    default: return unhandled(error);
  }
}
