import { failed, succeeded, type Result } from '../../../core/result';
import { atPlace } from '../../run/fields/addressed';
import { goodsAsOf, type Asked, type AskedFault } from '../goods/asked';

export async function dwellersAsked(ask: Asked): Promise<Result<unknown, AskedFault>> {
  const found = await goodsAsOf(ask);
  if (!found.ok) return found;
  const { address, moment, goods } = found.value;
  const dwellers = await atPlace(ask.take, 'dwellers', { address, moment });
  if (!dwellers.ok) return dwellers;
  const [action = 'crowd', townNumber, number] = ask.args, town = goods.all.towns[Number(townNumber)];
  if (!town) return failed({ kind: 'nothing-there', address, what: `town ${townNumber} of ${goods.all.towns.length}` });
  if (action === 'crowd') {
    const crowd = dwellers.value.crowd(town.town.address);
    return crowd.ok ? succeeded({ town: town.town.address, heads: town.town.heads, marks: crowd.value }) : crowd;
  }
  if (action === 'one') return dwellers.value.one(town.town.address, Number(number));
  if (action === 'body') return dwellers.value.body(town.town.address, Number(number));
  return failed({ kind: 'usage', say: 'Choose one, body or crowd.' });
}
