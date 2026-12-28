import type { PopulationCount } from '../../../settlements/units';
import { partSpecOf } from '../../kinds';
import type {
  HouseServiceReading,
  InfrastructureSlot,
  MissingHouseNet,
  Net,
  NetKindId,
  SolvedNet,
  TownGrowthLimit,
} from '../../types';
import {
  houseTierOf,
  requiredNetsForHouseTier,
  type StreetCorridorSummary,
  type TownBuildContext,
  type TownInfrastructure,
} from './context';

export function summarizeTownInfrastructure(
  ctx: TownBuildContext,
  nets: readonly Net[],
  solvedByKind: Readonly<Partial<Record<NetKindId, SolvedNet>>>,
  streetPipeIdsByStreet: Map<string, Partial<Record<NetKindId, string>>>,
): TownInfrastructure {
  const {
    town,
    site,
    peopleRecord,
    snapshot,
    choice,
    stages,
    masonryYear,
    electricYear,
    streetByPlotId,
    plotsByStreetId,
    elevAt,
  } = ctx;

  const houses: HouseServiceReading[] = [];
  for (const plot of town.plots) {
    const street = streetByPlotId.get(plot.id)!;
    const tier = houseTierOf(plot, stages);
    const requiredNets = requiredNetsForHouseTier(tier, choice);
    const servedNets: NetKindId[] = [];
    const missingNets: MissingHouseNet[] = [];

    const readDelivered = (k: NetKindId): number => {
      const solved = solvedByKind[k];
      if (!solved) return 0;
      return solved.nodeFlows[`${plot.id}/tap/${k}`]?.delivered ?? 0;
    };

    for (const k of choice.activeKinds) {
      const solved = solvedByKind[k];
      const flow = solved?.nodeFlows[`${plot.id}/tap/${k}`];
      if (flow && flow.satisfied && (flow.delivered > 0 || flow.requestedDemand === 0)) {
        servedNets.push(k);
      }
    }

    for (const reqKind of requiredNets) {
      if (servedNets.includes(reqKind)) continue;
      const solved = solvedByKind[reqKind];
      const flow = solved?.nodeFlows[`${plot.id}/tap/${reqKind}`];
      const reason = !snapshot.alive
        ? 'civilisation collapsed into ruins'
        : !solved
          ? `${reqKind} net not yet built at stage ${snapshot.stage}`
          : flow?.givenUpReason ?? `${reqKind} supply short or upstream link cut`;
      missingNets.push({ kind: reqKind, reason });
    }

    const waterFlow = solvedByKind.water?.nodeFlows[`${plot.id}/tap/water`];
    houses.push({
      plotId: plot.id,
      streetId: street.id,
      houseTier: tier,
      requiredNets,
      servedNets,
      missingNets,
      waterLps: readDelivered('water'),
      wasteLps: readDelivered('waste'),
      powerW: readDelivered('power') * 1000,
      heatW: readDelivered('heat') * 1000,
      fuelW: readDelivered('fuel') * 1000,
      messagesBps: readDelivered('messages') * 1000,
      airLps: readDelivered('air'),
      lightW: readDelivered('light') * 1000,
      soundRate: readDelivered('sound'),
      sheltered: !choice.activeKinds.includes('walls') || servedNets.includes('walls'),
      kept: servedNets.includes('keeping'),
      sicknessRate: waterFlow?.sicknessRate ?? 0,
      compliant: missingNets.length === 0 || missingNets.every(m => m.reason.length > 0),
    });
  }

  const streets: StreetCorridorSummary[] = town.streets.map(street => {
    const attached = plotsByStreetId.get(street.id) ?? [];
    const demandByKind: Partial<Record<NetKindId, number>> = {};
    const deliveredByKind: Partial<Record<NetKindId, number>> = {};
    for (const k of choice.activeKinds) {
      const solved = solvedByKind[k];
      if (!solved) continue;
      let dSum = 0;
      let delSum = 0;
      for (const p of attached) {
        const nf = solved.nodeFlows[`${p.id}/tap/${k}`];
        if (nf) {
          dSum += nf.requestedDemand;
          delSum += nf.delivered;
        }
      }
      demandByKind[k] = dSum;
      deliveredByKind[k] = delSum;
    }
    return {
      streetId: street.id,
      address: `${street.id}/infra`,
      builtYear: street.builtYear,
      points: street.points,
      elevationsM: street.points.map(elevAt),
      plotIds: attached.map(p => p.id),
      pipeIdsByKind: streetPipeIdsByStreet.get(street.id) ?? {},
      demandByKind,
      deliveredByKind,
    };
  });

  const slots: InfrastructureSlot[] = [];
  for (const net of nets) {
    const solved = solvedByKind[net.kind];
    for (const node of net.nodes) {
      if (node.role === 'user' || node.role === 'junction') continue;
      const nf = solved?.nodeFlows[node.id];
      const active = node.state !== 'ruined' && node.state !== 'failed';
      const powerW =
        net.kind === 'power'
          ? (nf?.sourceSupplied ?? 0) * 1000
          : nf?.powerUsedForPumpW ?? 0;
      const heatW =
        net.kind === 'heat' || net.kind === 'fuel'
          ? (nf?.sourceSupplied ?? 0) * 1000
          : powerW * 0.25;
      slots.push({
        id: `${node.id}/slot`,
        address: node.id,
        scale: 'town',
        netKind: net.kind,
        workKind: node.subkind,
        designBaseId: node.designBaseId,
        at: node.at,
        elevationM: node.elevationM,
        spanM: partSpecOf(net.kind, node.subkind).overheadHeightM + 8,
        capacity: node.capacity,
        powerW,
        heatW,
        builtYear: node.builtYear,
        state: node.state,
        active,
        stillTurning: false,
        why: node.why,
      });
    }
  }

  const byNetHeads: Partial<Record<NetKindId, PopulationCount>> = {};
  let minHeads = Infinity;
  let limitingNet: NetKindId = 'water';

  for (const k of choice.activeKinds) {
    const net = nets.find(n => n.kind === k);
    if (!net) continue;
    const totalCap = net.nodes
      .filter(n => (n.role === 'source' || n.role === 'change') && n.state !== 'ruined' && n.state !== 'failed')
      .reduce((s, n) => s + n.capacity, 0);
    const perHead =
      k === 'water'
        ? choice.waterPerHeadLps
        : k === 'waste'
          ? choice.wastePerHeadLps
          : k === 'power'
            ? choice.powerPerHeadKW
            : k === 'air'
              ? choice.airPerHeadLps
              : k === 'ways'
                ? 0.04
                : k === 'keeping' || k === 'walls'
                  ? 1
                  : 0;
    if (perHead > 0) {
      const supported = Math.floor(totalCap / perHead);
      byNetHeads[k] = supported;
      if (supported < minHeads) {
        minHeads = supported;
        limitingNet = k;
      }
    }
  }
  if (!Number.isFinite(minHeads)) minHeads = 0;

  const hasPressurisedWater =
    (solvedByKind.water?.net.nodes.some(n => n.subkind === 'water-tower' && n.state === 'working')) ?? false;
  const hasGridPower = (solvedByKind.power?.totalUserDelivered ?? 0) > 0;
  const maxStoreysSupported =
    hasPressurisedWater && hasGridPower && peopleRecord.baseRecord.usesLifts
      ? 12
      : masonryYear !== null
        ? 4
        : 2;

  const growthLimit: TownGrowthLimit = {
    maxSupportedHeads: minHeads,
    maxStoreysSupported,
    limitingNet,
    byNetHeads,
    why: `${limitingNet} net bears up to ${minHeads} heads; water pressure and power support up to ${maxStoreysSupported} storeys`,
  };

  const powerDeliveredW = (solvedByKind.power?.totalUserDelivered ?? 0) * 1000;
  const fuelDeliveredW = (solvedByKind.fuel?.totalUserDelivered ?? 0) * 1000;
  const lightPipedW = (solvedByKind.light?.totalUserDelivered ?? 0) * 1000;
  // source: luminous power share of urban power/fuel lamps (~ 8% electric, ~ 0.6% flame), 0 for sightless peoples.
  const nightLightPowerW = !choice.usesLamps || !snapshot.alive
    ? 0
    : electricYear !== null
      ? powerDeliveredW * 0.08 + lightPipedW * 0.1
      : fuelDeliveredW * 0.006;

  const wasteHeatPowerW =
    powerDeliveredW +
    (solvedByKind.power?.totalLosses ?? 0) * 1000 +
    fuelDeliveredW +
    (solvedByKind.heat?.totalUserDelivered ?? 0) * 1000;

  // source: fine particulate & soot emission factor ~ 1.8e-8 kg/J of uncleaned solid/mineral fuel burned.
  const cleanBurn = stages.has('system') ? 0.15 : electricYear !== null ? 0.45 : 1.0;
  const smokeFluxKgS = choice.canBurnFuel && snapshot.alive ? fuelDeliveredW * 1.8e-8 * cleanBurn : 0;

  return {
    townAddress: town.address,
    site,
    town,
    choice,
    nets,
    solvedByKind,
    streets,
    houses,
    slots,
    growthLimit,
    nightLightPowerW,
    wasteHeatPowerW,
    smokeFluxKgS,
  };
}
