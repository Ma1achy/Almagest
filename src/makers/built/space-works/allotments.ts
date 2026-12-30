import { failed, succeeded, type Result } from '../../../core/result';
import type { Answer, AnswerFault } from '../../../universe/address/faces';
import { type PlaceKey, placeParts, placeKey, holds } from '../../../universe/address/place-key';
import { validMoment, type Moment } from '../../../universe/time/clock';
import type { SettlementAllotment, SettlementClaim, SettlementShare, SettlementShortfall, SettlementSupply } from './gives';

const fitsNumber = (value: number) => Number.isFinite(value) && value >= 0;
const fitsSettlers = (value: number) => Number.isSafeInteger(value) && value >= 0;

function bad(says: string): Result<never, Extract<AnswerFault, { kind: 'outside-law' }>> {
  return failed({ kind: 'outside-law', law: 'enclosure allotment', says });
}

export function allotEnclosures(system: PlaceKey, moment: Moment, stockKg: number,
  supplies: readonly SettlementSupply[]): Answer<readonly SettlementAllotment[]> {
  if (!fitsNumber(stockKg)) return bad('Supply finite uncommitted stock in kilograms.');
  const sources = new Map<PlaceKey, { settlers: number; powerW: number; stockKg: number }>();
  const stocks = new Set<PlaceKey>();
  const claims = new Map<PlaceKey, { claim: SettlementClaim; sponsor: PlaceKey }>();
  for (const supply of supplies) {
    const { world, availableSettlers, availablePowerW } = supply;
    const address = placeParts(world);
    if (!address.ok || !address.value.body || address.value.thing || address.value.ground || placeKey(address.value) !== world ||
        !holds(system, world) || sources.has(world)) return bad('Give one supply from each sponsoring world in the system.');
    if (!fitsSettlers(availableSettlers) || !fitsNumber(availablePowerW)) return bad('Supply finite power and a whole number of settlers.');
    let suppliedKg = 0;
    for (const stock of supply.stock) {
      const place = placeParts(stock.address);
      if (!place.ok || !place.value.thing || placeKey(place.value) !== stock.address ||
          !holds(system, stock.address) || stocks.has(stock.address)) return bad('Give each stock batch one address and one sponsor.');
      if (!fitsNumber(stock.stockKg)) return bad('Give each stock batch a finite mass in kilograms.');
      stocks.add(stock.address);
      suppliedKg += stock.stockKg;
    }
    if (!fitsNumber(suppliedKg)) return bad('Give a finite total stock in kilograms.');
    sources.set(world, { settlers: availableSettlers, powerW: availablePowerW, stockKg: suppliedKg });
    for (const claim of supply.claims) {
      const address = placeParts(claim.address);
      if (!address.ok || !address.value.thing || placeKey(address.value) !== claim.address ||
          !holds(system, claim.address) || claims.has(claim.address)) return bad('Give each enclosure a unique address in the system.');
      if (!validMoment(String(claim.requestedAt)) || claim.requestedAt > moment ||
          !fitsNumber(claim.stockKg) || !fitsNumber(claim.powerW) || !fitsSettlers(claim.settlers)) {
        return bad('Give a dated claim with finite stock and power and a whole number of settlers.');
      }
      claims.set(claim.address, { claim, sponsor: world });
    }
  }
  const ordered = [...claims.values()].sort((a, b) => a.claim.requestedAt < b.claim.requestedAt ? -1
    : a.claim.requestedAt > b.claim.requestedAt ? 1 : a.claim.address < b.claim.address ? -1 : a.claim.address > b.claim.address ? 1 : 0);
  let remainingStockKg = stockKg;
  return succeeded(ordered.map(({ claim, sponsor }): SettlementAllotment => {
    const { address, stockKg, settlers, powerW } = claim, available = sources.get(sponsor)!;
    const issue = (): Result<SettlementShare, SettlementShortfall> => {
      const availableKg = Math.min(remainingStockKg, available.stockKg);
      if (stockKg > availableKg) return failed({ kind: 'stock-short', neededKg: stockKg, availableKg });
      if (settlers > available.settlers) return failed({ kind: 'settlers-short', neededPeople: settlers, availablePeople: available.settlers });
      if (powerW > available.powerW) return failed({ kind: 'power-short', neededW: powerW, availableW: available.powerW });
      remainingStockKg -= stockKg;
      available.stockKg -= stockKg;
      available.settlers -= settlers;
      available.powerW -= powerW;
      return succeeded({ stockKg, settlers, powerW });
    };
    return { address, sponsor, share: issue() };
  }));
}
