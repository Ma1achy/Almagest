import type { Change, GroundPoint } from '../../run/fields/index';
import type { PeopleWorldMap } from '../settlements/people-maps';
import { gridCellOf } from '../../../makers/built/settlements/siting/terrain';
import { localToSphereDir, sphereDirToLocal } from '../../../makers/built/settlements/world';
import type {
  RegionInfrastructure,
  UnitDir3,
  WorldInfrastructure,
} from '../../../makers/built/infrastructure';

function nearestInfraRegion(
  world: WorldInfrastructure,
  dir: UnitDir3,
): { readonly region: RegionInfrastructure; readonly eastM: number; readonly northM: number } | null {
  const radiusM = world.worldCiv.causes.radiusM;
  let best: { region: RegionInfrastructure; eastM: number; northM: number; distM: number } | null = null;
  for (const region of world.regions) {
    const [eastM, northM, cosAngle] = sphereDirToLocal(region.centreDir, dir, radiusM);
    if (cosAngle < 0) continue;
    if (Math.abs(eastM) <= region.grid.halfExtentM && Math.abs(northM) <= region.grid.halfExtentM) {
      const distM = Math.hypot(eastM, northM);
      if (!best || distM < best.distM) best = { region, eastM, northM, distM };
    }
  }
  return best;
}

export function buildInfrastructureWorldMaps(world: WorldInfrastructure | null): readonly PeopleWorldMap[] {
  if (!world) return [];
  const radiusM = world.worldCiv.causes.radiusM;

  const waterNetMap: PeopleWorldMap = {
    id: 'people-infra-water',
    name: 'Water supply and aqueducts',
    group: 'People',
    unit: 'L/s/km²',
    scale: { of: 'amount', low: 0.01, high: 400, log: true, ramp: 'sea' },
    read(dir) {
      const hit = nearestInfraRegion(world, dir);
      if (!hit) return 0;
      const cell = gridCellOf(hit.region.grid, hit.eastM, hit.northM);
      if (hit.region.grid.isSea[cell]) return NaN;
      let total = 0;
      for (const town of hit.region.towns) {
        const d = Math.hypot(hit.eastM - town.site.centre[0], hit.northM - town.site.centre[1]);
        const sigma = Math.max(150, town.town.radiusM);
        const areaKm2 = (Math.PI * sigma * sigma) / 1e6;
        const delivered = town.solvedByKind.water?.totalUserDelivered ?? 0;
        total += (delivered / Math.max(0.05, areaKm2)) * Math.exp(-((d / sigma) ** 2));
      }
      return total;
    },
    *courses() {
      for (const region of world.regions) {
        const regWater = region.solvedByKind.water;
        if (regWater) {
          for (const link of regWater.net.links) {
            const flow = regWater.linkFlows[link.id]?.flowIn ?? 0;
            for (let i = 1; i < link.points.length; i++) {
              yield {
                from: localToSphereDir(region.centreDir, link.points[i - 1]![0], link.points[i - 1]![1], radiusM),
                to: localToSphereDir(region.centreDir, link.points[i]![0], link.points[i]![1], radiusM),
                value: flow,
              };
            }
          }
        }
      }
    },
  };

  const powerNetMap: PeopleWorldMap = {
    id: 'people-infra-power',
    name: 'Power grid and beams',
    group: 'People',
    unit: 'kW/km²',
    scale: { of: 'amount', low: 0.1, high: 50000, log: true, ramp: 'embers' },
    read(dir) {
      const hit = nearestInfraRegion(world, dir);
      if (!hit) return 0;
      let total = 0;
      for (const town of hit.region.towns) {
        const d = Math.hypot(hit.eastM - town.site.centre[0], hit.northM - town.site.centre[1]);
        const sigma = Math.max(150, town.town.radiusM);
        const areaKm2 = (Math.PI * sigma * sigma) / 1e6;
        const kw = town.solvedByKind.power?.totalUserDelivered ?? 0;
        total += (kw / Math.max(0.05, areaKm2)) * Math.exp(-((d / sigma) ** 2));
      }
      return total;
    },
    *courses() {
      for (const region of world.regions) {
        const regPower = region.solvedByKind.power;
        if (!regPower) continue;
        for (const link of regPower.net.links) {
          const flow = regPower.linkFlows[link.id]?.flowIn ?? 0;
          for (let i = 1; i < link.points.length; i++) {
            yield {
              from: localToSphereDir(region.centreDir, link.points[i - 1]![0], link.points[i - 1]![1], radiusM),
              to: localToSphereDir(region.centreDir, link.points[i]![0], link.points[i]![1], radiusM),
              value: flow,
            };
          }
        }
      }
    },
  };

  const messagesMap: PeopleWorldMap = {
    id: 'people-infra-messages',
    name: 'Message wires, cables and relays',
    group: 'People',
    unit: 'kbit/s/km²',
    scale: { of: 'amount', low: 0.001, high: 1e5, log: true, ramp: 'violet' },
    read(dir) {
      const hit = nearestInfraRegion(world, dir);
      if (!hit) return 0;
      const areaKm2 = (4 * hit.region.grid.halfExtentM * hit.region.grid.halfExtentM) / 1e6;
      const kbps = hit.region.totalDeliveredByKind.messages ?? 0;
      return kbps / Math.max(1, areaKm2);
    },
    edges: {
      names: ['Runner post', 'Signal wire', 'Undersea cable', 'Radio and optical beam'],
      *all() {
        for (const region of world.regions) {
          const net = region.nets.find(n => n.kind === 'messages');
          if (!net) continue;
          for (const link of net.links) {
            const kind =
              link.subkind === 'undersea-cable'
                ? 2
                : link.subkind === 'beam-link'
                  ? 3
                  : link.subkind === 'signal-wire'
                    ? 1
                    : 0;
            for (let i = 1; i < link.points.length; i++) {
              yield {
                from: localToSphereDir(region.centreDir, link.points[i - 1]![0], link.points[i - 1]![1], radiusM),
                to: localToSphereDir(region.centreDir, link.points[i]![0], link.points[i]![1], radiusM),
                kind,
              };
            }
          }
        }
      },
    },
  };

  const healthSafetyMap: PeopleWorldMap = {
    id: 'people-infra-health',
    name: 'Clean water and drainage safety',
    group: 'People',
    unit: 'share',
    scale: { of: 'amount', low: 0, high: 1, ramp: 'sea' },
    read(dir) {
      const hit = nearestInfraRegion(world, dir);
      if (!hit) return 1;
      let worstSickness = 0;
      for (const town of hit.region.towns) {
        const d = Math.hypot(hit.eastM - town.site.centre[0], hit.northM - town.site.centre[1]);
        if (d <= town.town.radiusM * 1.4) {
          for (const house of town.houses) {
            if (house.sicknessRate > worstSickness) worstSickness = house.sicknessRate;
          }
        }
      }
      return Math.max(0, 1 - worstSickness);
    },
  };

  const yearsMap: PeopleWorldMap = {
    id: 'people-infra-years',
    name: 'Infrastructure age and ruins',
    group: 'People',
    unit: 'yr',
    scale: { of: 'amount', low: 0, high: 2500, ramp: 'grey' },
    read(dir) {
      const hit = nearestInfraRegion(world, dir);
      if (!hit) return 0;
      let oldestAge = 0;
      for (const town of hit.region.towns) {
        const d = Math.hypot(hit.eastM - town.site.centre[0], hit.northM - town.site.centre[1]);
        if (d <= town.town.radiusM * 1.2 && town.town.townAgeYears > oldestAge) {
          oldestAge = town.town.townAgeYears;
        }
      }
      return oldestAge;
    },
    spots: {
      names: ['Working work', 'Strained work', 'Reused ancient work', 'Ruined work'],
      *all() {
        const stateIndex = (state: string): number =>
          state === 'ruined' ? 3 : state === 'reused' ? 2 : state === 'strained' ? 1 : 0;
        for (const region of world.regions) {
          for (const slot of region.slots) {
            yield {
              at: localToSphereDir(region.centreDir, slot.at[0], slot.at[1], radiusM),
              kind: stateIndex(slot.state),
              wide: slot.spanM / radiusM,
              says: `${slot.workKind} (${slot.state}, built yr ${slot.builtYear}): ${slot.why}`,
            };
          }
        }
      },
    },
  };

  return [waterNetMap, powerNetMap, messagesMap, healthSafetyMap, yearsMap];
}

export function makeInfrastructureDamHeightChange(world: WorldInfrastructure): Change<'land.height'> {
  return {
    id: 'infrastructure-earthworks',
    field: 'land.height',
    order: 45,
    value(point: GroundPoint, beforeM: number): number {
      if (point.body !== world.bodyAddress) return beforeM;
      const hit = nearestInfraRegion(world, point.dir);
      if (!hit) return beforeM;
      for (const slot of hit.region.slots) {
        if (slot.workKind !== 'dam' && slot.workKind !== 'dyke') continue;
        const d = Math.hypot(hit.eastM - slot.at[0], hit.northM - slot.at[1]);
        if (d < slot.spanM) {
          const lift = (1 - d / slot.spanM) * 4.5;
          return beforeM + lift;
        }
      }
      return beforeM;
    },
  };
}
