import { add, len, scale, sub } from '../../../core/math/vec';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { PlaceKey } from '../../../universe/address/place-key';
import { seconds, steps, type Moment } from '../../../universe/time/clock';
import type { VehicleReading } from '../vehicles/record';
import { prepareCrowdPlan, sampleCorridorGeometry, type CrowdCrossing, type CrowdPlan } from './crowd-plan';
import { ceilingSteps, metresSince, WayReservations, type CrossingWindow } from './reserve';
import { checkCrossing, checkVehicleWay, type VehicleWay, type VehicleWayFault } from './vehicle-way';

export interface VehicleJourney {
  readonly address: PlaceKey;
  readonly way: string;
  readonly wanted: Moment;
  readonly direction: 1 | -1;
  readonly lane: number;
  readonly gapM: number;
  readonly after?: readonly PlaceKey[];
  readonly vehicle: VehicleReading;
}

export interface BookedJourney extends VehicleJourney {
  readonly start: Moment;
  readonly end: Moment;
  readonly lengthM: number;
}

export interface MovingVehicle {
  readonly address: PlaceKey;
  readonly journey: PlaceKey;
  readonly way: string;
  readonly positionM: Vec3;
  readonly heading: Vec3;
  readonly speedMps: number;
  readonly arcM: number;
  readonly turns: number;
  readonly shaftTurns?: number;
  readonly lampInputW: number;
  readonly driveWorkW: number;
  readonly drive: VehicleReading['drive'];
  readonly medium: VehicleReading['medium'];
  readonly material: string;
  readonly parts: VehicleReading['parts'];
}

export interface VehicleTraffic {
  readonly journeys: readonly BookedJourney[];
  at(moment: Moment): readonly MovingVehicle[];
}

const alongWay = (distanceM: number, lengthM: number, direction: VehicleJourney['direction']) =>
  direction === 1 ? distanceM : lengthM - distanceM;

function crossingWindows(
  crossings: readonly CrowdCrossing[], journey: VehicleJourney, lengthM: number, singleTrack: boolean,
): CrossingWindow[] {
  const { way, direction, vehicle, gapM } = journey;
  const { speedMps } = vehicle;
  const windows: CrossingWindow[] = [];
  for (const crossing of crossings) {
    const isPriority = crossing.priorityCorridorId === way;
    if (!isPriority && crossing.yieldCorridorId !== way) continue;
    const arcM = alongWay(isPriority ? crossing.priorityArcM : crossing.yieldArcM, lengthM, direction);
    const reachM = crossing.clearHalfSpanM + crossing.stopMarginM + vehicle.dimensions.lengthM / 2 + gapM;
    windows.push({ resource: 'cross:' + crossing.id, enterAfter: steps(Math.max(0, arcM - reachM) / speedMps),
      leaveAfter: ceilingSteps(Math.min(lengthM, arcM + reachM) / speedMps) });
  }
  if (singleTrack) windows.push({ resource: 'track:' + way, enterAfter: 0n, leaveAfter: ceilingSteps(lengthM / speedMps) });
  windows.push({ resource: 'vehicle:' + vehicle.address, enterAfter: 0n, leaveAfter: ceilingSteps(lengthM / speedMps) });
  return windows;
}

function motion(geometry: CrowdPlan, ways: ReadonlyMap<string, VehicleWay>, booked: BookedJourney, now: Moment): MovingVehicle {
  const { vehicle, way, start, lengthM, direction, lane } = booked;
  const travelledM = Math.min(lengthM, metresSince(start, now, vehicle.speedMps));
  const arcM = alongWay(travelledM, lengthM, direction);
  const corridor = ways.get(way)!;
  const handed = (corridor.rightHandTraffic ?? true) ? 1 : -1;
  const offsetM = corridor.singleTrack ? 0 : direction * handed * (lane + 0.5) * corridor.halfWidthM / corridor.lanesPerDirection;
  const shaftRevsPerS = vehicle.movement.shaftRevsPerS;
  const { posM, tangent, binormal } = sampleCorridorGeometry(geometry.corridors.get(way)!, arcM);
  return {
    address: vehicle.address, journey: booked.address, way, positionM: add(posM, binormal, offsetM),
    heading: scale(tangent, direction), speedMps: vehicle.speedMps, arcM,
    turns: travelledM * vehicle.movement.turnsPerM,
    shaftTurns: shaftRevsPerS === undefined ? undefined : seconds(now - start) * shaftRevsPerS, lampInputW: vehicle.movement.lampInputW,
    driveWorkW: vehicle.movement.driveWorkW, drive: vehicle.drive, medium: vehicle.medium, material: vehicle.material.id, parts: vehicle.parts,
  };
}

export function prepareVehicleTraffic(
  corridors: readonly VehicleWay[], traffic: readonly VehicleJourney[], crossings: readonly CrowdCrossing[],
): Result<VehicleTraffic, VehicleWayFault> {
  const ways = new Map(corridors.map(way => [way.id, way]));
  for (const way of corridors) {
    const { knots, radiusM } = way.way;
    if (!(radiusM > 0 && Number.isFinite(radiusM)) || knots.length < 2 ||
        knots.some((knot, i) => !knot.positionM.every(Number.isFinite) || !(len(knot.positionM) > 0) ||
          !Number.isFinite(knot.surfaceHeightM) || i > 0 && !(len(sub(knot.positionM, knots[i - 1]!.positionM)) > 0))) {
      return failed({ kind: 'uncertified-way', way: way.id, what: 'distinct surveyed knots on a world' });
    }
  }
  const geometry = prepareCrowdPlan(corridors, []);
  if (!geometry.ok)
    return failed({ kind: 'uncertified-way', way: geometry.error.corridor, what: 'a corridor with a length' });
  if (ways.size !== corridors.length)
    return failed({ kind: 'uncertified-way', way: '', what: 'distinct way identifiers' });
  const lengths = new Map([...geometry.value.corridors].map(([id, corridor]) => [id, corridor.totalLengthM]));
  const crossingIds = new Set<string>();
  for (const cross of crossings) {
    const viable = checkCrossing(cross, lengths);
    if (!viable.ok) return viable;
    if (crossingIds.has(cross.id)) return failed({ kind: 'invalid-crossing', crossing: cross.id });
    crossingIds.add(cross.id);
  }

  const reservations = new WayReservations();
  const arrivals = new Map<PlaceKey, Moment>();
  const journeys: BookedJourney[] = [];
  const sorted = [...traffic].sort((a, b) => a.wanted < b.wanted ? -1 : a.wanted > b.wanted ? 1 : a.address < b.address ? -1 : 1);
  for (const journey of sorted) {
    const way = ways.get(journey.way);
    if (!way) return failed({ kind: 'unknown-way', way: journey.way });
    if (arrivals.has(journey.address) || !Number.isFinite(journey.gapM) || journey.gapM < 0 ||
      !Number.isSafeInteger(journey.lane) || journey.lane < 0 || journey.lane >= way.lanesPerDirection ||
      (journey.direction !== 1 && journey.direction !== -1))
      return failed({ kind: 'invalid-journey', address: journey.address, says: 'Journeys need distinct addresses, a direction, lane and finite clearance.' });
    const lengthM = lengths.get(way.id)!;
    const passable = checkVehicleWay(way, journey.vehicle, lengthM);
    if (!passable.ok) return passable;
    const { speedMps, dimensions } = journey.vehicle;
    const windows = crossingWindows(crossings, journey, lengthM, way.singleTrack === true);
    let wanted = journey.wanted;
    for (const prior of journey.after ?? []) {
      const arrived = arrivals.get(prior);
      if (arrived === undefined)
        return failed({ kind: 'invalid-journey', address: journey.address, says: 'Book the incoming journeys before transferring their load.' });
      if (arrived > wanted) wanted = arrived;
    }
    const times = reservations.book({
      wanted, lane: JSON.stringify([way.id, journey.direction, journey.lane]),
      roadLengthM: lengthM, speedMps, lengthM: dimensions.lengthM, gapM: journey.gapM, windows,
    });
    arrivals.set(journey.address, times.end);
    journeys.push({ ...journey, ...times, lengthM });
  }
  const prepared = geometry.value;
  return succeeded({ journeys, at: now => journeys.filter(journey => journey.start <= now && now < journey.end)
    .map(journey => motion(prepared, ways, journey, now)) });
}
