import { failed, succeeded } from '../../../core/result';
import type { FarmRegion, FieldBoundary } from '../../../makers/built/farmland/gives';
import type { LinkFlowReading } from '../../../makers/built/networks/types';
import type { LocalPoint2 } from '../../../makers/built/settlements/units';
import { localToSphereDir } from '../../../makers/built/settlements/world';
import { lerp, near, type Point2 } from '../../../makers/built/towns/settlements/land/geo';
import type { FoundWay } from '../../../makers/built/ways/routes/search';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { atPlace } from '../../run/fields/addressed';

interface FieldAccess {
  readonly field: string;
  readonly entryM: LocalPoint2;
  readonly route: FoundWay;
}

function entryAt({ ringM, settlementCentreM }: FieldBoundary) {
  const ring: Point2[] = ringM.map(point => [...point]);
  let nearest = Infinity, entry = ring[0]!;
  for (const [i, start] of ring.entries()) {
    const end = ring[(i + 1) % ring.length]!;
    const [distanceSquaredM2, along] = near(start, end, ...settlementCentreM);
    if (distanceSquaredM2 < nearest) {
      nearest = distanceSquaredM2;
      entry = lerp(start, end, along);
    }
  }
  return entry;
}

export async function accessTo(take: Take, asked: PlaceAsked, region: FarmRegion, field: FieldBoundary,
  radiusM: number, mover: string): Promise<Answer<FieldAccess>> {
  const ways = await atPlace(take, 'ways', asked);
  if (!ways.ok) return ways;
  const entryM = entryAt(field);
  const from = localToSphereDir(region.centre, ...field.settlementCentreM, radiusM);
  const to = localToSphereDir(region.centre, ...entryM, radiusM);
  const route = await ways.value.between({ from: [...from], to: [...to], mover, layer: 'ground' });
  return route.ok ? succeeded({ field: field.address, entryM, route: route.value }) : route;
}

interface IrrigationDelivery {
  readonly net: string;
  readonly inlet: string;
  readonly deliveredLps: number;
  readonly shortfallLps: number;
  readonly links: readonly LinkFlowReading[];
}

export async function irrigationAt(take: Take, asked: PlaceAsked, field: string): Promise<Answer<readonly IrrigationDelivery[]>> {
  const networks = await atPlace(take, 'networks', asked);
  if (!networks.ok) return networks;
  const water = networks.value.nets('water');
  if (!water.ok) return water;
  const deliveries: IrrigationDelivery[] = [];
  for (const net of water.value) {
    const inlets = net.nodes.filter(node => node.role === 'user' && node.childScopeAddress === field);
    if (!inlets.length) continue;
    if (net.unit !== 'L/s') return failed({ kind: 'outside-law', law: 'field irrigation', says: `Give delivery in litres per second for ${net.id}.` });
    const flow = networks.value.flow(net.id);
    if (!flow.ok) return flow;
    for (const { id } of inlets) {
      const inlet = flow.value.nodeFlows[id];
      if (!inlet) return failed({ kind: 'part-not-in-yet', what: `solved water at inlet ${id}` });
      const links = Object.values(flow.value.linkFlows).filter(link => link.toNodeId === id || link.fromNodeId === id);
      deliveries.push({ net: net.id, inlet: id, deliveredLps: inlet.delivered, shortfallLps: inlet.shortfall, links });
    }
  }
  return deliveries.length ? succeeded(deliveries) : failed({ kind: 'part-not-in-yet', what: 'water deliveries addressed to this field' });
}
