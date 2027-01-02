import { angle } from '../../../core/math/vec';
import { failed, succeeded } from '../../../core/result';
import type { Answer, Face, Faces, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { steps, YEAR_S } from '../../../universe/time/clock';
import type { TownInfrastructure } from '../networks/grow/town/context';
import type { LocalPoint2 } from '../settlements/units';
import type { RegionDirection } from '../towns/buildings/foundation';
import type { MachineFittings, MachinePlace, MachineSite, MachineSites } from './gives';

interface TownMount {
  readonly parent: string;
  readonly use: MachinePlace['use'];
  readonly at: LocalPoint2;
  readonly builtYear: number;
  readonly networkW?: number;
  readonly why: string;
}
type Ground = Faces['ground'] extends Face<infer Reading> ? Reading : never;
const WORKSHOP = new Set(['work-smith', 'work-mill', 'work-factory']);

export function machineAtParent(parent: string): Answer<string> {
  const parts = placeParts(parent);
  if (!parts.ok || !parts.value.thing)
    return failed({ kind: 'outside-law', law: 'machine site address', says: 'Give the machine’s parent a town work or building address.' });
  return succeeded(placeKey({ ...parts.value, thing: parts.value.thing + '/machine' }));
}

export const holdsWorkshop = (use: string): boolean => WORKSHOP.has(use);

function* mounts(town: TownInfrastructure): Iterable<TownMount> {
  for (const work of town.town.works) {
    if (work.kind !== 'water-mill') continue;
    const source = town.slots.find(slot => slot.netKind === 'power' && slot.workKind === work.kind &&
      slot.at[0] === work.at[0] && slot.at[1] === work.at[1]);
    yield { parent: work.id, use: 'mill', at: work.at, builtYear: work.builtYear, networkW: source?.powerW, why: work.why };
  }
  for (const plot of town.town.plots) {
    if (!holdsWorkshop(plot.use)) continue;
    const service = town.houses.find(house => house.plotId === plot.id);
    yield { parent: plot.building.id, use: 'workshop', at: plot.centre, builtYear: plot.builtYear, networkW: service?.powerW, why: plot.why };
  }
}

export async function openMachineSites(take: Take, directionAt: RegionDirection): Promise<Face<MachineSites>> {
  return { async of(asked: PlaceAsked): Promise<Answer<MachineSites>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.star || !parts.value.body)
      return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for machine sites' });
    const { galaxy, star, body } = parts.value;
    const world = { ...asked, address: placeKey({ galaxy, star, body }) };
    const networkFace = await take('networks');
    if (!networkFace.ok) return networkFace;
    const network = await networkFace.value.of(world);
    if (!network.ok) return network;
    const works: typeof network.value & Partial<MachineFittings> = network.value;
    const plan = network.value.infrastructure?.('ground');
    if (!plan) return failed({ kind: 'part-not-in-yet', what: 'dated town works and workshop plots' });
    if (!plan.ok) return plan;
    const abandoned = plan.value.worldCiv.regions.find(region => region.settlements.beforeAbandonment)
      ?.settlements.beforeAbandonment?.moment;
    const historic = abandoned !== undefined && abandoned < asked.moment;
    const landscape = historic ? await networkFace.value.of({ ...world, moment: abandoned }) : network;
    if (!landscape.ok) return landscape;
    const plots = historic ? landscape.value.infrastructure?.('ground') : plan;
    if (!plots) return failed({ kind: 'part-not-in-yet', what: 'town works before abandonment' });
    if (!plots.ok) return plots;
    const groundFace = await take('ground');
    if (!groundFace.ok) return groundFace;
    const ground = await groundFace.value.of(world);
    if (!ground.ok) return ground;
    const { radiusM } = ground.value;
    const sites = new Map<string, { where: Omit<MachinePlace, 'heightM' | 'flowM3S'>; cellM: number }>();
    for (const region of plots.value.regions) {
      for (const town of region.towns) {
        for (const mount of mounts(town)) {
          const built = town.site.foundedMoment + steps(mount.builtYear * YEAR_S);
          if (built > asked.moment) continue;
          const parent = machineAtParent(mount.parent);
          if (!parent.ok) return parent;
          const address = parent.value;
          const direction = directionAt([...region.centreDir], ...mount.at, radiusM);
          sites.set(address, { cellM: region.grid.stepM, where: { address, parent: mount.parent, use: mount.use,
            direction: [...direction], built, networkW: historic ? undefined : mount.networkW, why: mount.why } });
        }
      }
    }
    const locate = (address: string): Answer<MachinePlace> => {
      const site = sites.get(address);
      if (!site) return failed({ kind: 'nothing-there', address, what: 'a dated machine site' });
      return measured(site.where, site.cellM, ground.value);
    };
    const nearby = (spot: Spot, reachM: number, most: number): Answer<readonly MachinePlace[]> => {
      const length = Math.hypot(...spot.direction);
      if (!(Math.abs(length - 1) <= 1e-6 && Number.isFinite(spot.cellM) && spot.cellM > 0 &&
          Number.isFinite(reachM) && reachM >= 0 && Number.isSafeInteger(most) && most >= 0)) {
        return failed({ kind: 'outside-law', law: 'machine site range',
          says: 'Give a unit direction, positive cell size, nonnegative range in metres and a whole count.' });
      }
      const found = [];
      const ordered = [...sites.values()].map(site => ({ site, distanceM: radiusM * angle(spot.direction, site.where.direction) }))
        .filter(hit => hit.distanceM <= reachM)
        .sort((a, b) => a.distanceM - b.distanceM || (a.site.where.address < b.site.where.address ? -1 : 1));
      for (const { site } of ordered.slice(0, most)) {
        const reading = measured(site.where, spot.cellM, ground.value);
        if (!reading.ok) return reading;
        found.push(reading.value);
      }
      return succeeded(found);
    };
    const fitted = (site: MachinePlace): Answer<MachineSite> => {
      const fitting = works.machineFitting?.(site);
      if (!fitting) return failed({ kind: 'part-not-in-yet', what: 'a fitted machine for the ' + site.use });
      if (!fitting.ok) return fitting;
      const { job, placement } = fitting.value;
      if (job.built < site.built || !(Number.isFinite(placement.spanM) && placement.spanM > 0))
        return failed({ kind: 'outside-law', law: 'machine fitting', says: 'Fit the machine after its site is built and give its span in metres.' });
      if (job.built > asked.moment) return failed({ kind: 'nothing-there', address: site.address, what: 'the machine before it was built' });
      return succeeded({ address: site.address, job, placement });
    };
    return succeeded({
      locate, nearby,
      one: (address): Answer<MachineSite> => {
        const site = locate(address);
        return site.ok ? fitted(site.value) : site;
      },
      near: (spot, reachM, most): Answer<readonly MachineSite[]> => {
        const found = nearby(spot, reachM, most);
        if (!found.ok) return found;
        const fittedSites = [];
        for (const site of found.value) {
          const fit = fitted(site);
          if (!fit.ok) return fit;
          fittedSites.push(fit.value);
        }
        return succeeded(fittedSites);
      },
    });
  } };
}

function measured(where: Omit<MachinePlace, 'heightM' | 'flowM3S'>, cellM: number, ground: Ground): Answer<MachinePlace> {
  const reading = ground.at({ direction: where.direction, cellM });
  if (!reading.ok) return reading;
  return succeeded({ ...where, heightM: reading.value.reliefM, flowM3S: reading.value.flowM3S });
}
