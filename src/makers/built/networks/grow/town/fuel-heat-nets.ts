import type { LocalPoint2 } from '../../../settlements/units';
import type { NetLink, NetNode } from '../../types';
import type { TownBuildContext } from './context';

export function buildTownFuelHub(
  ctx: TownBuildContext,
  netId: string,
  nodes: NetNode[],
  links: NetLink[],
): string {
  const {
    town,
    site,
    choice,
    snapshot,
    electricYear,
    industryYear,
    burnsForPower,
    outfallPt,
    stationFuelUserNodeId,
    hearthFuelUserNodeId,
    elevAt,
    makeNode,
    makeLink,
  } = ctx;

  const mineralFuel = snapshot.development.active.has('steam') && snapshot.development.energy.fossilW > 0;
  const yardId = `${netId}/source/wood-yard-0`;
  const yardPt: LocalPoint2 = [town.centre[0] - 55, town.centre[1] - 42];
  const yardZ = elevAt(yardPt);
  nodes.push(
    makeNode({
      id: yardId,
      netKind: 'fuel',
      role: 'source',
      subkind: mineralFuel ? 'coal-oil-works' : 'wood-yard',
      at: yardPt,
      elevationM: yardZ,
      capacity: Math.max(
        6000,
        site.populationCount * (choice.fuelPerHeadKW + choice.heatPerHeadKW * 3.8 + choice.powerPerHeadKW * 7.5) * 1.8,
      ),
      builtYear: 0,
      why:
        mineralFuel
          ? 'coal and mineral oil yard expanded over founding timber yard'
          : 'communal firewood and charcoal store',
    }),
  );

  if (industryYear !== null) {
    const depotId = `${netId}/store/fuel-depot`;
    nodes.push(
      makeNode({
        id: depotId,
        netKind: 'fuel',
        role: 'store',
        subkind: 'fuel-depot',
        at: [yardPt[0] - 18, yardPt[1] + 14],
        elevationM: yardZ,
        capacity: Math.max(2500, site.populationCount * choice.fuelPerHeadKW * 1.4),
        storeCapacity: Math.max(9000, site.populationCount * choice.fuelPerHeadKW * 5),
        builtYear: industryYear,
        why: 'winter bunker and liquid fuel tank depot',
      }),
    );
    links.push(
      makeLink({
        id: `${netId}/link/depot-tie`,
        netKind: 'fuel',
        subkind: electricYear !== null ? 'fuel-pipe' : 'fuel-cart-way',
        fromNodeId: yardId,
        toNodeId: depotId,
        bidirectional: true,
        points: [yardPt, [yardPt[0] - 18, yardPt[1] + 14]],
        elevationsM: [yardZ, yardZ],
        widthM: 1.5,
        builtYear: industryYear,
        follows: 'older-line',
        why: 'transfer line into winter fuel reserve',
      }),
    );
  }

  if (industryYear !== null && burnsForPower && choice.activeKinds.includes('power')) {
    const stationFuelDemandKW = Math.max(2500, site.populationCount * choice.powerPerHeadKW * 7.0);
    const stationPt: LocalPoint2 = [outfallPt[0] - 40, outfallPt[1] + 55];
    nodes.push(
      makeNode({
        id: stationFuelUserNodeId,
        netKind: 'fuel',
        role: 'user',
        subkind: 'fuel-depot',
        at: stationPt,
        elevationM: elevAt(stationPt),
        capacity: 0,
        demandBase: stationFuelDemandKW,
        priority: 4,
        builtYear: industryYear,
        why: 'fuel intake feeding thermal power station boilers',
      }),
    );
    links.push(
      makeLink({
        id: `${netId}/link/station-fuel`,
        netKind: 'fuel',
        subkind: electricYear !== null ? 'fuel-pipe' : 'fuel-cart-way',
        fromNodeId: yardId,
        toNodeId: stationFuelUserNodeId,
        bidirectional: false,
        points: [yardPt, stationPt],
        elevationsM: [yardZ, elevAt(stationPt)],
        widthM: 1.4,
        bearsScale: Math.max(3.0, (stationFuelDemandKW * 2.5) / (electricYear !== null ? 130000 : 6000)),
        builtYear: industryYear,
        follows: 'older-line',
        why: 'bulk fuel line feeding town power station',
      }),
    );
  }

  if (choice.needsDistrictHeat) {
    const hearthFuelDemandKW = Math.max(1200, site.populationCount * choice.heatPerHeadKW * 3.4);
    nodes.push(
      makeNode({
        id: hearthFuelUserNodeId,
        netKind: 'fuel',
        role: 'user',
        subkind: 'fuel-depot',
        at: town.centre,
        elevationM: town.baseElevationM,
        capacity: 0,
        demandBase: hearthFuelDemandKW,
        priority: 4,
        builtYear: 0,
        why: 'fuel feed for communal district hearth',
      }),
    );
    links.push(
      makeLink({
        id: `${netId}/link/hearth-fuel-0`,
        netKind: 'fuel',
        subkind: electricYear !== null ? 'fuel-pipe' : 'fuel-cart-way',
        fromNodeId: yardId,
        toNodeId: hearthFuelUserNodeId,
        bidirectional: false,
        points: [yardPt, town.centre],
        elevationsM: [yardZ, town.baseElevationM],
        widthM: 1.5,
        bearsScale: Math.max(2.5, (hearthFuelDemandKW * 2.5) / (electricYear !== null ? 130000 : 6000)),
        builtYear: 0,
        follows: 'street',
        why: 'fuel haulage feeding communal district hearth',
      }),
    );
  }

  return yardId;
}

export function buildTownHeatHub(
  ctx: TownBuildContext,
  netId: string,
  nodes: NetNode[],
  links: NetLink[],
): string {
  const { town, site, choice, masonryYear, hearthFuelUserNodeId, makeNode, makeLink } = ctx;
  const hearthId = `${netId}/change/hearth-house-0`;
  const storeId = `${netId}/store/heat-store`;
  nodes.push(
    makeNode({
      id: hearthId,
      netKind: 'heat',
      role: choice.activeKinds.includes('fuel') ? 'change' : 'source',
      subkind: 'hearth-house',
      at: town.centre,
      elevationM: town.baseElevationM,
      capacity: Math.max(3200, site.populationCount * choice.heatPerHeadKW * 3.2),
      builtYear: 0,
      coupledFuelNodeId: choice.activeKinds.includes('fuel') ? hearthFuelUserNodeId : undefined,
      why: 'communal hearth and district boiler warming cold-climate streets',
    }),
  );
  if (masonryYear !== null) {
    nodes.push(
      makeNode({
        id: storeId,
        netKind: 'heat',
        role: 'store',
        subkind: 'heat-store',
        at: [town.centre[0] + 15, town.centre[1] + 15],
        elevationM: town.baseElevationM,
        capacity: Math.max(1500, site.populationCount * choice.heatPerHeadKW),
        storeCapacity: Math.max(6000, site.populationCount * choice.heatPerHeadKW * 4),
        builtYear: masonryYear,
        why: 'stone thermal mass holding heat across bitter nights',
      }),
    );
    links.push(
      makeLink({
        id: `${netId}/link/heat-store`,
        netKind: 'heat',
        subkind: 'heat-pipe',
        fromNodeId: hearthId,
        toNodeId: storeId,
        bidirectional: true,
        points: [town.centre, [town.centre[0] + 15, town.centre[1] + 15]],
        elevationsM: [town.baseElevationM, town.baseElevationM],
        widthM: 1.0,
        builtYear: masonryYear,
        follows: 'street',
        why: 'insulated masonry flue charging thermal rock store',
      }),
    );
  }
  return hearthId;
}
