import { goodOf } from './index';

export interface Market { readonly address: string; readonly price: number; readonly surplusKg: number; readonly shortKg: number }
export interface Road { readonly from: string; readonly to: string; readonly lengthKm: number; readonly costPerTonneKm: number; readonly speedMs: number }
export interface Shipment { readonly good: string; readonly from: string; readonly to: string; readonly kg: number; readonly lostKg: number; readonly costHoursPerKg: number }

// source: Smil 2017, Energy and Civilization: a porter carries 30 kg at 5 km an hour, so a tonne-kilometre on foot is some 6.7 hours
export const HOURS_PER_TONNE_KM_AT_FOOT = 6.7;

export const travelDays = (road: Road): number => road.lengthKm * 1000 / road.speedMs / 86400;
export const carriageHours = (road: Road): number => road.costPerTonneKm * HOURS_PER_TONNE_KM_AT_FOOT * road.lengthKm / 1000;

export function tradeGood(good: string, markets: readonly Market[], roads: readonly Road[]): readonly Shipment[] {
  const keeps = goodOf(good).keepsDays, at = new Map(markets.map(m => [m.address, m]));
  const left = new Map(markets.map(m => [m.address, m.surplusKg])), wants = new Map(markets.map(m => [m.address, m.shortKg]));
  const offers = roads.flatMap(road => [[road.from, road.to], [road.to, road.from]].flatMap(([from, to]) => {
    const seller = at.get(from!), buyer = at.get(to!), days = travelDays(road), carry = carriageHours(road);
    if (!seller || !buyer || !(seller.surplusKg > 0) || !(buyer.shortKg > 0) || days >= keeps) return [];
    const gain = buyer.price - seller.price - carry;
    return gain > 0 ? [{ from: from!, to: to!, gain, days, carry }] : [];
  })).sort((a, b) => b.gain - a.gain || a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  return offers.flatMap(offer => {
    const lost = offer.days / keeps, arrives = 1 - lost;
    const sent = Math.min(left.get(offer.from)!, wants.get(offer.to)! / arrives);
    if (!(sent > 0)) return [];
    left.set(offer.from, left.get(offer.from)! - sent);
    wants.set(offer.to, wants.get(offer.to)! - sent * arrives);
    return [{ good, from: offer.from, to: offer.to, kg: sent, lostKg: sent * lost, costHoursPerKg: offer.carry }];
  });
}
