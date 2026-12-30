import { succeeded } from '../../../core/result';
import type { Dwellers } from '../../../makers/built/settlements/people/dweller-face';
import type { Answer, Face, Take, UniverseAsked } from '../../../universe/address/faces';
import { atPlace } from '../../run/fields/addressed';
import { dwellersOf } from './dweller';

export async function openDwellers(take: Take, _universe: UniverseAsked): Promise<Face<Dwellers>> {
  return { async of(asked): Promise<Answer<Dwellers>> {
    const peoples = await atPlace(take, 'peoples', asked);
    if (!peoples.ok) return peoples;
    const goods = await atPlace(take, 'goods', asked);
    if (!goods.ok) return goods;
    const ages = await atPlace(take, 'ages', asked);
    if (!ages.ok) return ages;
    return succeeded(dwellersOf(peoples.value.people, goods.value.all, asked.moment, dayOf(ages.value)));
  } };
}

// source: OURS, a world that turns in under 10 or over 48 hours does not set its people's day, which is 24
export function dayOf(age: { readonly body?: { readonly day?: number } | null }): number {
  const day = age.body?.day;
  return day !== undefined && day >= 36000 && day <= 172800 ? day : 86400;
}
