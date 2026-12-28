import type { Watts } from '../../settlements/units';
import { solveNetFlow, type FlowSolveContext } from './index';
import { evaluateWasteWaterSickness, type Net, type NetKindId, type SolvedNet } from '../sickness';

export function solveCoupledNets(
  nets: readonly Net[],
  context: FlowSolveContext,
): Readonly<Record<NetKindId, SolvedNet>> {
  const byKind = new Map<NetKindId, Net>();
  for (const net of nets) byKind.set(net.kind, net);

  const solved: Partial<Record<NetKindId, SolvedNet>> = {};

  const fuelNet = byKind.get('fuel');
  let fuelPoolKW = 0;
  if (fuelNet) {
    const solvedFuel = solveNetFlow(fuelNet, context);
    solved.fuel = solvedFuel;
    fuelPoolKW = solvedFuel.totalUserDelivered + solvedFuel.totalSourceIn;
  }

  const powerNet = byKind.get('power');
  let scopePowerPoolW = context.scopePowerPoolW ?? 0;
  const availablePowerByNodeW: Record<string, Watts> = { ...(context.availablePowerByNodeW ?? {}) };

  if (powerNet) {
    const fuelByPowerNode: Record<string, number> = { ...(context.availableFuelByNodeKW ?? {}) };
    if (fuelNet && solved.fuel) {
      for (const pNode of powerNet.nodes) {
        if (pNode.coupledFuelNodeId) {
          fuelByPowerNode[pNode.id] = solved.fuel.nodeFlows[pNode.coupledFuelNodeId]?.delivered ?? 0;
        } else if (pNode.subkind === 'power-station' && !Object.hasOwn(fuelByPowerNode, pNode.id)) {
          fuelByPowerNode[pNode.id] = fuelPoolKW;
        }
      }
    }
    const solvedPower = solveNetFlow(powerNet, {
      ...context,
      availableFuelByNodeKW: fuelNet ? fuelByPowerNode : context.availableFuelByNodeKW,
    });
    solved.power = solvedPower;
    for (const pNode of powerNet.nodes) {
      const reading = solvedPower.nodeFlows[pNode.id];
      if (reading) {
        availablePowerByNodeW[pNode.id] = reading.delivered * 1000;
      }
    }
    for (const net of nets) {
      if (net.kind === 'power' || net.kind === 'fuel') continue;
      for (const node of net.nodes) {
        if (node.coupledPowerNodeId) {
          const deliveredKW = solvedPower.nodeFlows[node.coupledPowerNodeId]?.delivered ?? 0;
          availablePowerByNodeW[node.id] = deliveredKW * 1000;
        }
      }
    }
    const activePowerSupplyKW = solvedPower.net.nodes
      .filter(n => n.state !== 'ruined' && n.state !== 'failed' && !(context.cutIds?.has(n.id)))
      .reduce((s, n) => s + (n.role === 'source' || n.role === 'change' ? n.capacity : 0), 0);
    if (context.scopePowerPoolW === undefined) {
      const allPowerLinksCut =
        solvedPower.net.links.length > 0 && solvedPower.net.links.every(l => context.cutIds?.has(l.id));
      scopePowerPoolW = allPowerLinksCut ? 0 : Math.max(solvedPower.totalUserDelivered * 1000, activePowerSupplyKW * 500);
    }
  }

  const remainingOrder: readonly NetKindId[] = [
    'water',
    'waste',
    'heat',
    'air',
    'light',
    'sound',
    'messages',
    'ways',
    'walls',
    'keeping',
  ];

  for (const kind of remainingOrder) {
    const net = byKind.get(kind);
    if (!net) continue;
    solved[kind] = solveNetFlow(net, {
      ...context,
      availablePowerByNodeW,
      scopePowerPoolW,
    });
  }

  if (solved.water && solved.waste) {
    solved.water = evaluateWasteWaterSickness(
      solved.water,
      solved.waste,
      node =>
        node.coupledPowerNodeId
          ? (availablePowerByNodeW[node.id] ?? 0) > 0
          : scopePowerPoolW > 0,
      context.hydrology,
    );
  }

  return solved as Readonly<Record<NetKindId, SolvedNet>>;
}
