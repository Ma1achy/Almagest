import { partSpecOf } from '../../kinds';
import type { LocalPoint2 } from '../../../settlements/units';
import type { NetLink, NetNode } from '../../types';
import type { TownBuildContext } from './context';

export function buildTownWaterHub(
  ctx: TownBuildContext,
  netId: string,
  nodes: NetNode[],
  links: NetLink[],
  reasons: string[],
): string | undefined {
  const {
    town,
    site,
    peopleRecord,
    choice,
    ageYears,
    stages,
    masonryYear,
    industryYear,
    maxPlotStoreys,
    maxPlotElevM,
    grid,
    outfallPt,
    wellPt,
    wellZ,
    pumpPowerUserNodeId,
    elevAt,
    makeNode,
    makeLink,
  } = ctx;

  const well = town.works.find(work => work.kind === 'well-house');
  const source = well ?? grid.nearestSurfaceWater(site.centre);
  if (!source) return undefined;
  const intake = 'wellDepthM' in source ? undefined : source;
  const wellId = well ? `${netId}/source/well-0` : `${netId}/junction/distribution`;
  nodes.push(makeNode({
    id: wellId,
    netKind: 'water',
    role: well ? 'source' : 'junction',
    subkind: well ? 'well' : 'ditch',
    at: wellPt,
    elevationM: wellZ,
    capacity: well ? partSpecOf('water', 'well').baseCapacity : 0,
    builtYear: 0,
    why: well?.why ?? 'distribution point for the surface intake',
  }));
  if (well) reasons.push(well.why, 'Sustainable groundwater yield is not in yet. Flows use the installed well rating.');
  if (intake) {
    const springId = `${netId}/source/spring-0`;
    nodes.push(makeNode({
      id: springId,
      netKind: 'water',
      role: 'source',
      subkind: 'spring',
      at: intake.at,
      elevationM: intake.elevationM,
      capacity: partSpecOf('water', 'spring').baseCapacity,
      builtYear: 0,
      why: 'intake at the nearest surveyed surface fresh water',
    }));
    links.push(makeLink({
      id: `${netId}/link/ditch-0`,
      netKind: 'water',
      subkind: 'ditch',
      fromNodeId: springId,
      toNodeId: wellId,
      bidirectional: false,
      points: [intake.at, wellPt],
      elevationsM: [intake.elevationM, wellZ],
      widthM: 1.4,
      builtYear: 0,
      keeper: industryYear !== null ? 'household' : undefined,
      follows: 'spring-slope',
      why: 'open water channel to the town centre',
    }));
    reasons.push('Fresh surface water feeds the channel. Flows use the installed intake rating.');
  }
  let hubNodeId = wellId;
  if (masonryYear !== null && intake) {
    const damId = `${netId}/source/dam`;
    const damPt = intake.at;
    const damZ = intake.elevationM;
    nodes.push(
      makeNode({
        id: damId,
        netKind: 'water',
        role: 'source',
        subkind: 'dam',
        at: damPt,
        elevationM: damZ,
        headM: 8,
        capacity: partSpecOf('water', 'dam').baseCapacity,
        builtYear: masonryYear,
        why: 'masonry headwater weir and settling basin added as town outgrew its first ditch',
      }),
    );
    links.push(
      makeLink({
        id: `${netId}/link/aqueduct`,
        netKind: 'water',
        subkind: 'aqueduct',
        fromNodeId: damId,
        toNodeId: wellId,
        bidirectional: false,
        points: [damPt, wellPt],
        elevationsM: [damZ, wellZ],
        widthM: 2.6,
        builtYear: masonryYear,
        follows: 'river',
        why: 'arched stone aqueduct carrying clean upland water beside the older ditch',
      }),
    );
    reasons.push('masonry dam and aqueduct at the surface intake');
  }

  if (
    choice.waterPerHeadLps > 0.0005 &&
    peopleRecord.baseRecord.food.irrigationShare >= 0.35 &&
    ageYears >= 40 &&
    stages.has('farming')
  ) {
    const fieldUserId = `${netId}/user/fields-40`;
    const fieldPt: LocalPoint2 = [outfallPt[0] + 65, outfallPt[1] + 20];
    const fieldZ = Math.max(0.2, wellZ - 1.5);
    nodes.push(
      makeNode({
        id: fieldUserId,
        netKind: 'water',
        role: 'user',
        subkind: 'spring',
        at: fieldPt,
        elevationM: fieldZ,
        capacity: 0,
        demandBase: Math.max(2, site.arableHa * 0.08 * peopleRecord.baseRecord.food.irrigationShare),
        priority: 1,
        builtYear: 40,
        why: 'irrigated arable terraces and garden plots below town',
      }),
    );
    links.push(
      makeLink({
        id: `${netId}/link/canal-to-field-40`,
        netKind: 'water',
        subkind: 'canal-to-field',
        fromNodeId: wellId,
        toNodeId: fieldUserId,
        bidirectional: false,
        points: [wellPt, fieldPt],
        elevationsM: [wellZ, fieldZ],
        widthM: 2.2,
        builtYear: 40,
        follows: 'river',
        why: 'gravity irrigation canal drawing surplus water to fields',
      }),
    );
  }

  if (industryYear !== null) {
    const pumpId = `${netId}/change/pump`;
    const towerId = `${netId}/store/water-tower`;
    const riverIntakePt = intake?.at ?? wellPt;
    const riverIntakeZ = 'wellDepthM' in source ? source.elevationM - source.wellDepthM : source.elevationM;
    const towerPt: LocalPoint2 = [town.centre[0] - 32, town.centre[1] + 34];
    const towerZ = Math.max(town.baseElevationM, elevAt(towerPt));
    const towerHeadM = Math.max(32, maxPlotElevM - towerZ + maxPlotStoreys * 3.2 + 8);
    const townWaterLps = Math.max(80, site.populationCount * choice.waterPerHeadLps * 2.5);
    nodes.push(
      makeNode({
        id: pumpId,
        netKind: 'water',
        role: 'change',
        subkind: 'pump-house',
        at: riverIntakePt,
        elevationM: riverIntakeZ,
        headM: 0,
        capacity: Math.max(420, townWaterLps * 1.6),
        builtYear: industryYear,
        coupledPowerNodeId: choice.activeKinds.includes('power') ? pumpPowerUserNodeId : undefined,
        why: 'powered intake pump lifting water into elevated storage tower',
      }),
      makeNode({
        id: towerId,
        netKind: 'water',
        role: 'store',
        subkind: 'water-tower',
        at: towerPt,
        elevationM: towerZ,
        headM: towerHeadM,
        capacity: Math.max(260, townWaterLps * 1.4),
        storeCapacity: Math.max(850, townWaterLps * 4),
        storeLevel: Math.max(580, townWaterLps * 3),
        builtYear: industryYear,
        why: 'elevated iron water tower holding pressure head for multi-storey blocks and evening peak',
      }),
    );
    links.push(
      makeLink({
        id: `${netId}/link/rising-main`,
        netKind: 'water',
        subkind: 'pipe',
        fromNodeId: pumpId,
        toNodeId: towerId,
        bidirectional: false,
        points: [riverIntakePt, towerPt],
        elevationsM: [riverIntakeZ, towerZ],
        widthM: 0.8,
        bearsScale: Math.max(2.8, townWaterLps / 60),
        builtYear: industryYear,
        follows: 'older-line',
        why: 'pumped rising main requiring live mechanical or electric power to lift water uphill',
      }),
      makeLink({
        id: `${netId}/link/tower-tie`,
        netKind: 'water',
        subkind: 'ring-main',
        fromNodeId: towerId,
        toNodeId: wellId,
        bidirectional: true,
        points: [towerPt, wellPt],
        elevationsM: [towerZ, wellZ],
        widthM: 0.9,
        bearsScale: Math.max(2.2, townWaterLps / 120),
        builtYear: industryYear,
        redundantCorridor: true,
        follows: 'street',
        why: 'trunk main uniting water tower head with central town distribution',
      }),
    );
    hubNodeId = towerId;
    reasons.push('pumped rising main and water tower pressurise ring of mains');
  }

  return hubNodeId;
}

export function buildTownWasteHub(
  ctx: TownBuildContext,
  netId: string,
  nodes: NetNode[],
  reasons: string[],
): string {
  const {
    site,
    choice,
    ageYears,
    electricYear,
    minPlotElevM,
    outfallPt,
    outfallZ,
    wellZ,
    cleanPowerUserNodeId,
    makeNode,
  } = ctx;

  const tipId = `${netId}/source/outfall-0`;
  const safeOutfallPt: LocalPoint2 = [outfallPt[0] + 210, outfallPt[1] - 210];
  const safeOutfallZ = Math.min(outfallZ - 4, wellZ - 8, minPlotElevM - 5.5);
  if (electricYear !== null) {
    const cleanId = `${netId}/change/clean-works`;
    const townWasteLps = Math.max(240, site.populationCount * choice.wastePerHeadLps * 2.4);
    nodes.push(
      makeNode({
        id: cleanId,
        netKind: 'waste',
        role: 'change',
        subkind: 'clean-works',
        at: safeOutfallPt,
        elevationM: safeOutfallZ,
        headM: 0,
        capacity: Math.max(520, townWasteLps),
        treatmentShare: 0.92,
        builtYear: electricYear,
        coupledPowerNodeId: choice.activeKinds.includes('power') ? cleanPowerUserNodeId : undefined,
        why: 'downstream sewage treatment works cleaning town effluent before river return',
      }),
    );
    reasons.push('powered clean-works treats town sewage downstream of water intakes');
    return cleanId;
  }

  const townWasteLps = Math.max(180, site.populationCount * choice.wastePerHeadLps * 2.0);
  nodes.push(
    makeNode({
      id: tipId,
      netKind: 'waste',
      role: 'source',
      subkind: 'tip',
      at: safeOutfallPt,
      elevationM: safeOutfallZ,
      headM: 0,
      capacity: Math.max(340, townWasteLps),
      builtYear: Math.min(ageYears, 20),
      why: 'downslope drainage outfall sited below town water intakes',
    }),
  );
  return tipId;
}
