import { failed, succeeded } from '../../../../core/result';
import { starLight } from '../../../../makers/built/settlements/people/polities';
import { lightTravelTicksForPc, spaceDistance3Pc } from '../../../../makers/built/settlements/units';
import type { Answer } from '../../../../universe/address/faces';
import { placeKey, placeParts } from '../../../../universe/address/place-key';
import { atPlace } from '../../../run/fields/addressed';
import type { BuiltVerbAsk } from '../asked';
import { relationsAt } from '../relations';

export async function civilisationAsked(ask: BuiltVerbAsk): Promise<Answer<unknown>> {
  const raw = ask.flags.address ?? ask.address ?? '';
  const parts = placeParts(raw);
  if (!parts.ok || !parts.value.star) return failed({ kind: 'outside-law', law: 'civilisations', says: 'Give a star address with --address.' });
  const { galaxy, star } = parts.value;
  const address = placeKey({ galaxy, star });
  const distant = ask.flags.from;
  let distancePc = 0;
  if (distant !== undefined) {
    const from = distant.split(',').map(Number);
    if (from.length !== 3 || !from.every(Number.isFinite)) {
      return failed({ kind: 'outside-law', law: 'observer', says: 'Give three comma-separated galaxy coordinates in parsecs.' });
    }
    const tree = await atPlace(ask.take, 'star-tree', { address: placeKey({ galaxy }), moment: ask.moment });
    if (!tree.ok) return tree;
    const entry = tree.value.branches?.star(address);
    if (!entry) return failed({ kind: 'part-not-in-yet', what: 'star positions' });
    if (!entry.ok) return entry;
    distancePc = spaceDistance3Pc(entry.value.atPc, [from[0]!, from[1]!, from[2]!]);
  }
  const emissionMoment = ask.moment - lightTravelTicksForPc(distancePc);
  const query = await atPlace(ask.take, 'civilisations', { address, moment: emissionMoment });
  if (!query.ok) return query;
  if (ask.args[0] === 'relation') {
    const neighbour = placeParts(ask.args[1] ?? '');
    if (!neighbour.ok || !neighbour.value.star) return failed({ kind: 'outside-law', law: 'civilisation relation', says: 'Give the second star address.' });
    const other = await atPlace(ask.take, 'civilisations', {
      address: placeKey({ galaxy: neighbour.value.galaxy, star: neighbour.value.star }), moment: emissionMoment,
    });
    if (!other.ok) return other;
    return relationsAt(ask.take, query.value, other.value);
  }
  const { answer, ...light } = starLight(query.value, distancePc);
  return succeeded({
    address, moment: String(answer.moment), status: answer.status, why: answer.why,
    holder: answer.holder?.polity.home.address ?? null,
    heldSince: answer.holder?.since.toString() ?? null,
    waiting: answer.waiting.map(claim => claim.polity.home.address),
    ruins: answer.ruins.map(claim => ({ home: claim.polity.home.address, until: String(claim.until) })),
    population: answer.snapshot?.populationCount ?? 0, ...light,
  });
}
