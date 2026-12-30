import { succeeded, type Result } from '../../../core/result';
import { flowsFor, runnable, type Circumstances, type EconomyFault, type Flows, type Run } from '../../../makers/built/goods/economy';
import { costsOf, priceOf, stockDays } from '../../../makers/built/goods/price';
import { tradeGood, type Market, type Road, type Shipment } from '../../../makers/built/goods/trade';
import type { Stock, Town, TownEconomy, Works } from '../../../makers/built/goods/shape';
import type { AbilityId } from '../../../makers/built/settlements/development/abilities';

export interface Carriers { readonly costPerTonneKm: number; readonly speedMs: number }
export interface Community {
  readonly towns: readonly Town[];
  readonly able: ReadonlySet<AbilityId>;
  readonly inWater: boolean;
  readonly powerPerHeadW: number;
  readonly carriers: Carriers;
}

// source: OURS, a working head gives 8 hours a day; FAO/WHO 2004, some 60 in 100 heads are of working age
export const HOURS_PER_WORKER_DAY = 8, WORKING_SHARE = 0.6;
// source: OURS, a town keeps a month of what keeps; a want one part in a hundred unmet is told as short
const BUFFER_DAYS = 30, NEAREST = 24, BENDS = 1.3, LEAST_SHORT = 0.01;

export function circumstancesOf(town: Town, c: Community): Circumstances {
  const { ground } = town;
  return { able: c.able, inWater: c.inWater, woodNearby: ground.wood, oreNearby: ground.ore, coalNearby: ground.coal, nativeMetalNearby: ground.nativeMetal,
    ventsNearby: ground.vents, shellNearby: ground.shell, powerW: c.powerPerHeadW * town.heads, fuelled: c.able.has('fire') || c.powerPerHeadW > 0 };
}

export function roadsOf(towns: readonly Town[], carriers: Carriers): readonly Road[] {
  const roads = new Map<string, Road>();
  for (const from of towns) {
    const near = towns.filter(t => t !== from && t.region === from.region)
      .map(to => ({ to, m: Math.sqrt((to.atM[0] - from.atM[0]) ** 2 + (to.atM[1] - from.atM[1]) ** 2) }))
      .sort((a, b) => a.m - b.m || a.to.address.localeCompare(b.to.address)).slice(0, NEAREST);
    for (const { to, m } of near) {
      const [a, b] = [from.address, to.address].sort();
      roads.set(`${a}|${b}`, { from: a!, to: b!, lengthKm: m * BENDS / 1000, costPerTonneKm: carriers.costPerTonneKm, speedMs: carriers.speedMs });
    }
  }
  return [...roads.values()];
}

export interface Worked { readonly towns: readonly TownEconomy[]; readonly flows: Flows; readonly shipments: readonly Shipment[] }

export function workedEconomy(c: Community): Result<Worked, EconomyFault> {
  const heads = c.towns.reduce((s, t) => s + t.heads, 0);
  const could = c.towns.map(t => runnable(circumstancesOf(t, c)).makes);
  const flows = flowsFor(union(c, heads), heads, 1);
  if (!flows.ok) return flows;
  const all = flows.value, costs = costsOf(all), roads = roadsOf(c.towns, c.carriers);
  const wants = c.towns.map(town => {
    const want: Record<string, number> = {};
    for (const [good, kg] of Object.entries(all.consumed)) want[good] = kg * town.heads / Math.max(1, heads);
    return want;
  });
  const made = c.towns.map(() => ({} as Record<string, number>)), batchesOf = new Map<string, readonly number[]>();
  for (const run of usersFirst(all.runs)) {
    const batches = placed(c.towns, could, wants, run);
    batchesOf.set(run.making.id, batches);
    batches.forEach((n, i) => {
      for (const p of [...run.making.takes, ...run.making.tools]) wants[i]![p.good] = (wants[i]![p.good] ?? 0) + p.kg * n;
      for (const p of run.making.gives) made[i]![p.good] = (made[i]![p.good] ?? 0) + p.kg * n;
    });
  }
  const goods = [...new Set([...Object.keys(all.made), ...Object.keys(all.consumed), ...Object.keys(all.used)])].sort();
  const shipments: Shipment[] = [], short = c.towns.map(() => ({} as Record<string, number>));
  for (const good of goods) {
    const cost = costs[good] ?? 0;
    const markets: Market[] = c.towns.map((town, i) => {
      const supply = made[i]![good] ?? 0, need = wants[i]![good] ?? 0;
      return { address: town.address, surplusKg: Math.max(0, supply - need), shortKg: Math.max(0, need - supply), price: priceOf(cost, need || supply, Math.max(supply, need / 100)) || cost };
    });
    const sent = tradeGood(good, markets, roads);
    shipments.push(...sent);
    markets.forEach((market, i) => {
      const arrived = sent.filter(s => s.to === market.address).reduce((s, x) => s + x.kg - x.lostKg, 0);
      const missing = market.shortKg - arrived;
      if (missing > LEAST_SHORT * (wants[i]![good] ?? 0)) short[i]![good] = missing;
    });
  }
  const towns = c.towns.map((town, i): TownEconomy => {
    const works: Works[] = all.runs.flatMap(run => {
      const batches = batchesOf.get(run.making.id)![i]!;
      if (!(batches > 0)) return [];
      const hours = run.making.workHours * batches;
      return [{ town: town.address, making: run.making.id, place: run.making.place, hands: Math.ceil(hours / HOURS_PER_WORKER_DAY - 1e-9), workHoursDay: hours,
        powerW: run.making.powerJ * batches / 86400, waterKgDay: run.making.draws.waterKg * batches, toolsKg: run.making.tools.reduce((s, p) => s + p.kg, 0) * batches,
        batchesDay: batches, gives: Object.fromEntries(run.making.gives.map(p => [p.good, p.kg * batches])) }];
    });
    const stocks: Stock[] = Object.keys(wants[i]!).sort().map(good => {
      const need = wants[i]![good]!, supply = made[i]![good] ?? 0, keeps = stockDays(good, BUFFER_DAYS);
      return { good, kg: need * keeps, needKgDay: need, priceHoursKg: priceOf(costs[good] ?? 0, need, Math.max(supply, need / 4)) };
    });
    return { town, works, stocks, madeKgDay: made[i]!, consumedKgDay: Object.fromEntries(Object.entries(all.consumed).map(([g, kg]) => [g, kg * town.heads / Math.max(1, heads)])), shortKgDay: short[i]! };
  });
  return succeeded({ towns, flows: all, shipments });
}

function union(c: Community, heads: number): Circumstances {
  const any = (pick: (t: Town) => boolean) => c.towns.some(pick);
  return { able: c.able, inWater: c.inWater, woodNearby: any(t => t.ground.wood), oreNearby: any(t => t.ground.ore), coalNearby: any(t => t.ground.coal),
    nativeMetalNearby: any(t => t.ground.nativeMetal), ventsNearby: any(t => t.ground.vents), shellNearby: any(t => t.ground.shell), powerW: c.powerPerHeadW * heads, fuelled: c.able.has('fire') || c.powerPerHeadW > 0 };
}

function usersFirst(runs: readonly Run[]): readonly Run[] {
  const left = [...runs], order: Run[] = [];
  while (left.length) {
    const i = left.findIndex(run => !left.some(other => other !== run && [...other.making.takes, ...other.making.tools].some(p => run.making.gives.some(g => g.good === p.good))));
    order.push(...left.splice(Math.max(0, i), 1));
  }
  return order;
}

function placed(towns: readonly Town[], could: readonly ReadonlyMap<string, unknown>[], wants: readonly Readonly<Record<string, number>>[], run: Run): number[] {
  const able = towns.map((_, i) => run.making.gives.some(p => could[i]!.get(p.good) === run.making));
  const good = run.making.gives.find(p => wants.some(w => (w[p.good] ?? 0) > 0))?.good ?? run.making.gives[0]!.good;
  const can = able.some(Boolean) ? able : towns.map(() => true);
  const canHeads = towns.reduce((s, t, i) => s + (can[i] ? t.heads : 0), 0);
  const abroad = wants.reduce((s, w, i) => s + (can[i] ? 0 : w[good] ?? 0), 0);
  const weights = towns.map((t, i) => can[i] ? (wants[i]![good] ?? 0) + abroad * t.heads / Math.max(1, canHeads) : 0);
  const sum = weights.reduce((s, n) => s + n, 0);
  return weights.map((w, i) => sum > 0 ? run.batches * w / sum : can[i] ? run.batches * towns[i]!.heads / canHeads : 0);
}
