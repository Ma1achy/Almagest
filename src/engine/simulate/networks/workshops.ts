import type { WorldInfrastructure } from '../../../makers/built/networks/grow/world';
import type { Workshop } from '../../../makers/built/networks/gives';
import { failed, succeeded } from '../../../core/result';
import type { Answer, Take } from '../../../universe/address/faces';
import { countAt } from './stores';

export const WORKSHOP_STOCK = '@infrastructure.stock';

export function workshopStock(input: string): Answer<readonly { material: string; massKg: number }[]> {
  const items = new Map<string, number>();
  for (const entry of input.split(',')) {
    const [material, mass, ...extra] = entry.trim().split(/\s+/);
    const massKg = Number(mass);
    if (!material || items.has(material) || !mass || !/^\d+(?:\.\d+)?$/.test(mass) || !Number.isFinite(massKg) || extra.length) {
      return failed({ kind: 'outside-law', law: 'stock', says: 'List each material once with its mass in kilograms, separated by commas.' });
    }
    items.set(material, massKg);
  }
  return succeeded(Array.from(items, ([material, massKg]) => ({ material, massKg })));
}

export async function workshops(take: Take, world: WorldInfrastructure): Promise<Workshop[]> {
  const moment = world.worldCiv.snapshot.moment;
  return Promise.all(world.regions.flatMap(region => region.towns.flatMap(({ town, solvedByKind }) =>
    town.plots.filter(plot => plot.use.startsWith('work-')).map(async (plot): Promise<Workshop> => {
      const count = await countAt(take, { address: plot.id, moment }, WORKSHOP_STOCK, 'a workshop stock count');
      const loads = Object.values(solvedByKind).flatMap(solved => {
        if (!solved) return [];
        const flow = solved.nodeFlows[`${plot.id}/tap/${solved.net.kind}`];
        return flow ? [{ kind: solved.net.kind, unit: solved.net.unit, demand: flow.requestedDemand,
          received: flow.delivered, shortfall: flow.shortfall }] : [];
      });
      return { address: plot.id, town: town.address, use: plot.use, workers: plot.workers,
        regionDirection: region.centreDir, centreM: plot.centre, elevationM: plot.elevationM,
        loadBasis: 'network design',
        waterSource: solvedByKind.water ? succeeded(solvedByKind.water.net.reasons)
          : failed({ kind: 'part-not-in-yet', what: 'a surveyed source for this water network' }),
        stock: count.ok ? workshopStock(count.value) : count,
        supply: loads.length ? succeeded(loads) : failed({ kind: 'part-not-in-yet' as const, what: 'connections to this workshop' }) };
    }))));
}
