import { failed, succeeded, unhandled } from '../../../core/result';
import type { Goods, Town } from '../../../makers/built/goods/shape';
import type { Answer, Face, Take, UniverseAsked } from '../../../universe/address/faces';
import { atPlace } from '../../run/fields/addressed';
import { economyAt, type Peopled } from './economy-at';

export async function openGoods(take: Take, _universe: UniverseAsked): Promise<Face<Goods>> {
  return { async of(asked): Promise<Answer<Goods>> {
    const found = await atPlace(take, 'peoples', asked);
    if (!found.ok) return found;
    const world = await found.value.world?.();
    const sites: Town[] = [];
    if (world?.ok) world.value.regions.forEach((region, r) => region.settlements.sites.forEach(site => sites.push({
      address: site.address, heads: site.populationCount + site.ruralPopulationCount, region: r, atM: [site.centre[0], site.centre[1]], ground: { ore: site.isMining, wood: false, coal: false, nativeMetal: false, vents: false, shell: false, salt: site.isHarbour },
    })));
    const economy = economyAt(found.value.people as Peopled, asked.moment, sites.length ? sites : undefined);
    if (!economy.ok) {
      switch (economy.error.kind) {
        case 'goods-go-round': return failed({ kind: 'outside-law', law: 'goods', says: `The makings of ${economy.error.goods} need each other` });
        case 'makes-energy': return failed({ kind: 'outside-law', law: 'first law', says: `${economy.error.making} gives more energy than it takes` });
        case 'nobody': return failed({ kind: 'nothing-there', address: asked.address, what: 'people at this date' });
        default: return unhandled(economy.error);
      }
    }
    const all = economy.value;
    return succeeded({ all, at: address => all.towns.find(t => t.town.address === address) });
  } };
}

