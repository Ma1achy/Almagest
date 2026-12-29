import { failed, succeeded, unhandled } from '../../../core/result';
import { allNetsInWorld } from '../../../makers/built/networks/grow/world';
import { foodTrade } from '../../../makers/built/networks/food-trade';
import type { Answer } from '../../../universe/address/faces';
import type { BuiltVerbAsk } from '../settlements/asked';
import { atPlace } from '../../run/fields/addressed';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { CLOSED_LINK } from './changes';
import { runInfrastructureVerb, sayInfrastructureFault, type InfrastructureVerbAction } from './verb';

interface NetworkVerbAsk extends BuiltVerbAsk {
  readonly visit?: { change(address: string, key: string, value: string): Promise<Answer<void>> };
}

export async function infrastructureAsked(ask: NetworkVerbAsk): Promise<Answer<unknown>> {
  const parts = placeParts(ask.flags.address ?? ask.address ?? '');
  if (!parts.ok || !parts.value.body) return failed({ kind: 'outside-law', law: 'infrastructure', says: 'Give a world address with --address.' });
  const { galaxy, star, body } = parts.value;
  const address = placeKey({ galaxy, star, body });
  const [action = 'summary', input, ...rest] = ask.args;
  const actions: readonly string[] = ['summary', 'net', 'trace', 'cut', 'years', 'slots', 'why', 'trade', 'close'];
  if (!actions.includes(action)) return failed({ kind: 'outside-law', law: 'infrastructure', says: 'Choose summary, net, trace, cut, close, years, slots, why or trade.' });
  const found = await atPlace(ask.take, 'networks', { address, moment: ask.moment });
  if (!found.ok) return found;
  const world = found.value.infrastructure?.('ground');
  if (!world) return failed({ kind: 'part-not-in-yet', what: 'dated infrastructure' });
  if (!world.ok) return world;
  if (action === 'close') {
    if (!ask.visit) return failed({ kind: 'part-not-in-yet', what: 'saving a network closure on this visit' });
    const link = allNetsInWorld(world.value).flatMap(net => net.links).find(item => item.id === input);
    if (!link) return failed({ kind: 'nothing-there', address, what: 'network link ' + input });
    const saved = await ask.visit.change(address, CLOSED_LINK, link.id);
    return saved.ok ? succeeded({ address, link: link.id, since: String(ask.moment) }) : saved;
  }
  if (action === 'trade') {
    const rationKgPerPersonDay = Number(input);
    const trade = foodTrade(world.value, rationKgPerPersonDay);
    if (trade.ok) return succeeded({ rationKgPerPersonDay, date: String(ask.moment), regions: trade.value });
    switch (trade.error.kind) {
      case 'invalid-ration':
        return failed({ kind: 'outside-law', law: 'food trade', says: 'Give the ration in kilograms per person per day.' });
      case 'no-freight-net':
        return failed({ kind: 'part-not-in-yet', what: 'a freight network for ' + trade.error.region });
      default: return unhandled(trade.error);
    }
  }
  const answer = runInfrastructureVerb({
    action: action as InfrastructureVerbAction, address: ask.flags.scope,
    netKind: action === 'net' ? input : undefined, targetId: action === 'trace' ? input : undefined,
    cutIds: action === 'cut' && input ? [input, ...rest] : undefined,
  }, world.value, ask.how.peoples);
  if (!answer.ok) return failed({ kind: 'outside-law', law: 'infrastructure', says: sayInfrastructureFault(answer.error) });
  const space = found.value.infrastructure?.('orbit');
  return succeeded({ ...answer.value, ...space && !space.ok && { missingOrbit: space.error } });
}
