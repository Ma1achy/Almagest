import { failed, succeeded, type Result } from '../../../core/result';
import { solveNetFlow } from './flow';
import type { RegionInfrastructure } from './grow/region';
import type { WorldInfrastructure } from './grow/world';
import type { NetNode } from './types';

interface TownTrade {
  readonly address: string;
  readonly suppliedTonnesPerHour: number;
  readonly receivedTonnesPerHour: number;
  readonly shortfallTonnesPerHour: number;
}

interface FoodTrade {
  readonly region: string;
  readonly towns: readonly TownTrade[];
  readonly corridors: readonly { readonly id: string; readonly tonnesPerHour: number }[];
}

type FoodTradeFault =
  | { readonly kind: 'invalid-ration'; readonly kgPerPersonDay: number }
  | { readonly kind: 'no-freight-net'; readonly region: string };

function tonnesPerHour(people: number, kgPerPersonDay: number): number {
  // source: a tonne is 1000 kilograms and a day is 24 hours, SI Brochure.
  return people * kgPerPersonDay / (1000 * 24);
}

function tradeIn(region: RegionInfrastructure, gravityMs2: number, kgPerPersonDay: number):
Result<FoodTrade, FoodTradeFault> {
  const roads = region.solvedByKind.ways;
  if (!roads) return failed({ kind: 'no-freight-net', region: region.regionAddress });
  const townsByAddress = new Map(region.towns.map(town => [town.site.address, town.site]));
  const nodes = roads.net.nodes.flatMap((node): NetNode[] => {
    const site = node.childScopeAddress && townsByAddress.get(node.childScopeAddress);
    if (!site) return [];
    const surplusHeads = site.localFoodCapacityHeads - site.populationCount - site.ruralPopulationCount;
    const balance = tonnesPerHour(surplusHeads, kgPerPersonDay);
    return [{
      ...node, role: balance > 0 ? 'source' : balance < 0 ? 'user' : 'junction',
      subkind: balance > 0 ? 'food-surplus' : 'food-market',
      capacity: Math.max(0, balance), demandBase: Math.max(0, -balance),
      why: site.why,
    }];
  });
  const ids = new Set(nodes.map(node => node.id));
  const links = roads.net.links.flatMap(link => {
    if (!ids.has(link.fromNodeId) || !ids.has(link.toNodeId)) return [];
    const reading = roads.linkFlows[link.id];
    if (!reading || reading.state === 'failed' || reading.state === 'ruined') return [];
    return [{ ...link, bearsNow: reading.bearsNow, lossPerKm: 0 }];
  });
  const trade = solveNetFlow({ ...roads.net, nodes, links }, { gravityMs2, centreDir: region.centreDir, fixedDemand: true });
  return succeeded({
    region: region.regionAddress,
    towns: nodes.map(node => {
      const { sourceSupplied, delivered, shortfall } = trade.nodeFlows[node.id]!;
      return { address: node.childScopeAddress!, suppliedTonnesPerHour: sourceSupplied,
        receivedTonnesPerHour: delivered, shortfallTonnesPerHour: shortfall };
    }),
    corridors: links.map(link => ({ id: link.id, tonnesPerHour: trade.linkFlows[link.id]!.flowOut })),
  });
}

export function foodTrade(world: WorldInfrastructure, kgPerPersonDay: number): Result<readonly FoodTrade[], FoodTradeFault> {
  if (!Number.isFinite(kgPerPersonDay) || kgPerPersonDay <= 0) return failed({ kind: 'invalid-ration', kgPerPersonDay });
  const trade: FoodTrade[] = [];
  for (const region of world.regions) {
    if (!region.towns.length) continue;
    const shipped = tradeIn(region, world.worldCiv.causes.gravityMs2, kgPerPersonDay);
    if (!shipped.ok) return shipped;
    trade.push(shipped.value);
  }
  return succeeded(trade);
}
