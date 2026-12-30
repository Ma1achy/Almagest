import { failed, succeeded, unhandled } from '../../../core/result';
import { allNetsInWorld } from '../../../makers/built/networks/grow/world';
import { foodTrade } from '../../../makers/built/networks/food-trade';
import type { Answer } from '../../../universe/address/faces';
import type { BuiltVerbAsk } from '../settlements/asked';
import { atPlace } from '../../run/fields/addressed';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { WORKSHOP_STOCK, workshopStock } from './workshops';
import { FOOD_COUNT, foodCount } from './stores';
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
  const actions: readonly string[] = ['summary', 'workshops', 'vehicles', 'stock', 'count', 'net', 'trace', 'cut', 'years', 'slots', 'why', 'trade', 'close'];
  if (!actions.includes(action)) return failed({ kind: 'outside-law', law: 'infrastructure', says: 'Choose summary, workshops, vehicles, stock, count, net, trace, cut, close, years, slots, why or trade.' });
  const found = await atPlace(ask.take, 'networks', { address, moment: ask.moment });
  if (!found.ok) return found;
  if (action === 'vehicles') return found.value.vehicleWorks?.()
    ?? failed({ kind: 'part-not-in-yet', what: 'vehicle works' });
  if (action === 'workshops') return found.value.workshops ? succeeded(await found.value.workshops())
    : failed({ kind: 'part-not-in-yet', what: 'workshop sites and loads' });
  const world = found.value.infrastructure?.('ground');
  if (!world) return failed({ kind: 'part-not-in-yet', what: 'dated infrastructure' });
  if (!world.ok) return world;
  if (action === 'stock') {
    if (!ask.visit) return failed({ kind: 'part-not-in-yet', what: 'saving a stock count on this visit' });
    if (!input || !world.value.regions.some(region => region.towns.some(({ town }) =>
      town.plots.some(plot => plot.id === input && plot.use.startsWith('work-'))))) {
      return failed({ kind: 'outside-law', law: 'stock', says: 'Choose a workshop on this world.' });
    }
    const stock = workshopStock(rest[0] ?? '');
    if (!stock.ok) return stock;
    const saved = await ask.visit.change(input, WORKSHOP_STOCK, rest[0]!);
    return saved.ok ? succeeded({ address: input, moment: String(ask.moment), items: stock.value }) : saved;
  }
  if (action === 'count') {
    if (!ask.visit) return failed({ kind: 'part-not-in-yet', what: 'saving a food count on this visit' });
    if (!input || !world.value.regions.some(region => region.regionAddress === input)) {
      return failed({ kind: 'outside-law', law: 'food count', says: 'Choose a farm region on this world.' });
    }
    const counted = foodCount(input, ask.moment, rest[0] ?? '');
    if (!counted.ok) return counted;
    const saved = await ask.visit.change(input, FOOD_COUNT, rest[0]!);
    return saved.ok ? succeeded({ address: input, moment: String(ask.moment), unit: 'g' }) : saved;
  }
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
