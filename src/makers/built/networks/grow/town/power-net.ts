import { partSpecOf } from '../../kinds';
import type { LocalPoint2 } from '../../../settlements/units';
import type { NetLink, NetNode } from '../../types';
import type { TownBuildContext } from './context';

export function buildTownPowerHub(
  ctx: TownBuildContext,
  netId: string,
  nodes: NetNode[],
  links: NetLink[],
): string | undefined {
  const {
    town,
    site,
    causes,
    choice,
    snapshot,
    electricYear,
    industryYear,
    burnsForPower,
    maxPlotStoreys,
    maxPlotElevM,
    outfallPt,
    outfallZ,
    pumpPowerUserNodeId,
    cleanPowerUserNodeId,
    stationFuelUserNodeId,
    elevAt,
    makeNode,
    makeLink,
  } = ctx;

  const millWork = town.works.find(w => w.kind === 'water-mill');
  const solar = electricYear !== null && snapshot.development.energy.sunW > 0;
  const station = industryYear !== null && (burnsForPower || solar);
  if (!millWork && !station) return undefined;
  const millId = `${netId}/source/mill-0`;
  if (millWork) nodes.push(
    makeNode({
      id: millId,
      netKind: 'power',
      role: 'source',
      subkind: 'water-mill',
      at: millWork.at,
      elevationM: millWork.elevationM,
      capacity: partSpecOf('power', 'water-mill').baseCapacity,
      builtYear: millWork.builtYear,
      why: 'waterwheel mill harnessing stream drop through town',
    }),
  );
  let hubNodeId = millId;

  if (station) {
    const stationId = `${netId}/change/power-station`;
    const stationPt: LocalPoint2 = [outfallPt[0] - 40, outfallPt[1] + 55];
    const stationZ = elevAt(stationPt);
    nodes.push(
      makeNode({
        id: stationId,
        netKind: 'power',
        role: burnsForPower ? 'change' : 'source',
        subkind: burnsForPower ? 'power-station' : 'solar-collector',
        at: stationPt,
        elevationM: stationZ,
        capacity: Math.max(3500, site.populationCount * choice.powerPerHeadKW * 3.2),
        builtYear: industryYear,
        coupledFuelNodeId: burnsForPower && choice.activeKinds.includes('fuel') ? stationFuelUserNodeId : undefined,
        why: burnsForPower
          ? 'generating station converting fuel into town grid power'
          : 'solar collectors feeding the town grid',
      }),
    );
    if (millWork) links.push(
      makeLink({
        id: `${netId}/link/mill-tie`,
        netKind: 'power',
        subkind: electricYear !== null ? 'wire' : 'mill-shaft',
        fromNodeId: stationId,
        toNodeId: millId,
        bidirectional: true,
        points: [stationPt, millWork.at],
        elevationsM: [stationZ, millWork.elevationM],
        widthM: 1.0,
        builtYear: industryYear,
        redundantCorridor: true,
        follows: 'older-line',
        why: 'tie line uniting new power station with historic mill site',
      }),
    );
    hubNodeId = stationId;
  }

  if (electricYear !== null) {
    const storeId = `${netId}/store/power-store`;
    const subId = `${netId}/change/substation`;
    const subPt: LocalPoint2 = [town.centre[0] + 22, town.centre[1] - 24];
    const subZ = elevAt(subPt);
    nodes.push(
      makeNode({
        id: storeId,
        netKind: 'power',
        role: 'store',
        subkind: 'power-store',
        at: subPt,
        elevationM: subZ,
        capacity: Math.max(800, site.populationCount * choice.powerPerHeadKW * 0.6),
        storeCapacity: Math.max(2400, site.populationCount * choice.powerPerHeadKW * 2.0),
        builtYear: electricYear,
        why: 'grid reserve smoothing evening load surge',
      }),
      makeNode({
        id: subId,
        netKind: 'power',
        role: 'change',
        subkind: 'substation',
        at: subPt,
        elevationM: subZ,
        capacity: Math.max(4500, site.populationCount * choice.powerPerHeadKW * 3.4),
        builtYear: electricYear,
        why: 'central transformer substation stepping power down to street mains',
      }),
    );
    links.push(
      makeLink({
        id: `${netId}/link/station-sub`,
        netKind: 'power',
        subkind: 'wire',
        fromNodeId: hubNodeId,
        toNodeId: subId,
        bidirectional: true,
        points: [nodes[nodes.length - 3]!.at, subPt],
        elevationsM: [nodes[nodes.length - 3]!.elevationM, subZ],
        widthM: 1.2,
        bearsScale: Math.max(2.5, (site.populationCount * choice.powerPerHeadKW * 4.0) / 55000),
        builtYear: electricYear,
        redundantCorridor: true,
        follows: 'street',
        why: 'doubled primary feeder into town substation',
      }),
      makeLink({
        id: `${netId}/link/store-sub`,
        netKind: 'power',
        subkind: 'wire',
        fromNodeId: storeId,
        toNodeId: subId,
        bidirectional: true,
        points: [subPt, [subPt[0] + 6, subPt[1] + 6]],
        elevationsM: [subZ, subZ],
        widthM: 1.0,
        builtYear: electricYear,
        follows: 'street',
        why: 'busbar coupling reserve store to substation',
      }),
    );
    hubNodeId = subId;
  }

  if (industryYear !== null && choice.activeKinds.includes('water')) {
    const liftHeadEstM = Math.max(45, maxPlotElevM - town.baseElevationM + maxPlotStoreys * 3.5 + 15);
    const pumpDemandKW = Math.max(
      120,
      ((1000 * causes.gravityMs2 * 1e-3 * liftHeadEstM) / 0.68) *
        (site.populationCount * choice.waterPerHeadLps * 2.5) /
        1000,
    );
    nodes.push(
      makeNode({
        id: pumpPowerUserNodeId,
        netKind: 'power',
        role: 'user',
        subkind: electricYear === null ? 'mill-shaft' : 'substation',
        at: town.centre,
        elevationM: town.baseElevationM,
        capacity: 0,
        demandBase: pumpDemandKW,
        priority: 4,
        builtYear: industryYear,
        why: 'dedicated power feed driving water pump-house',
      }),
    );
    links.push(
      makeLink({
        id: `${netId}/link/pump-feed`,
        netKind: 'power',
        subkind: electricYear !== null ? 'wire' : 'mill-shaft',
        fromNodeId: hubNodeId,
        toNodeId: pumpPowerUserNodeId,
        bidirectional: false,
        points: [town.centre, [town.centre[0] - 16, town.centre[1] + 18]],
        elevationsM: [town.baseElevationM, town.baseElevationM],
        widthM: 0.8,
        bearsScale: Math.max(1.5, (pumpDemandKW * 2.5) / (electricYear !== null ? 55000 : 90)),
        builtYear: industryYear,
        redundantCorridor: electricYear !== null,
        follows: 'street',
        why: 'dedicated feeder supplying water pump-house',
      }),
    );
  }

  if (electricYear !== null && choice.activeKinds.includes('waste')) {
    nodes.push(
      makeNode({
        id: cleanPowerUserNodeId,
        netKind: 'power',
        role: 'user',
        subkind: 'substation',
        at: outfallPt,
        elevationM: outfallZ,
        capacity: 0,
        demandBase: 65,
        priority: 4,
        builtYear: electricYear,
        why: 'dedicated power feed running sewage clean-works',
      }),
    );
    links.push(
      makeLink({
        id: `${netId}/link/clean-feed`,
        netKind: 'power',
        subkind: 'wire',
        fromNodeId: hubNodeId,
        toNodeId: cleanPowerUserNodeId,
        bidirectional: false,
        points: [town.centre, outfallPt],
        elevationsM: [town.baseElevationM, outfallZ],
        widthM: 0.8,
        builtYear: electricYear,
        follows: 'river',
        why: 'power line serving downstream sewage treatment works',
      }),
    );
  }

  return hubNodeId;
}
