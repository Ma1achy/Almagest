import { expect, it } from 'vitest';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { steps, YEAR_STEPS } from '../../../../../src/universe/time/clock';
import type { VehicleReading } from '../../../../../src/makers/built/vehicles/record';
import type { FoundWay, WayKnot, WaySearchStats } from '../../../../../src/makers/built/ways/routes/search';
import type { CrowdCrossing } from '../../../../../src/makers/built/ways/crowd-plan';
import { prepareVehicleTraffic, type VehicleJourney } from '../../../../../src/makers/built/ways/vehicle-traffic';
import type { VehicleWay } from '../../../../../src/makers/built/ways/vehicle-way';

const body = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as const, body: 'A1' };
const address = (thing: string) => placeKey({ ...body, star: [...body.star], thing });
const worldAddress = placeKey({ ...body, star: [...body.star] });
const stats: WaySearchStats = { nodesExpanded: 0, edgesTested: 0, tilesMade: 0, samplesRead: 0, coarseLevel: 0,
  fineLevel: 0, windowsTotal: 0, windowsRefined: 0, mostHurry: 0 };
const path = (x: number, y: number): FoundWay => {
  const knot = (sign: number): WayKnot => ({
    dir: [1, 0, 0], positionM: [1e7, sign * x, sign * y], surfaceHeightM: 0, offsetFromSurfaceM: 0,
    layer: 'ground', mode: 'walk', level: 0, arriveMoment: 0n, cumulativeCostS: 0, cumulativeDistanceM: sign === -1 ? 0 : 100,
    why: 'survey fixture',
  });
  const knots = [knot(-1), knot(1)];
  return { whoId: 'test', worldAddress, radiusM: 1e7, departMoment: 0n, arriveMoment: 0n, totalCostS: 0, totalDurationS: 0,
    totalDistanceM: 100, knots, coarseKnots: knots, stats };
};
const street: VehicleWay = { id: 'street', way: path(50, 0), halfWidthM: 4, lanesPerDirection: 1,
  medium: 'ground', maxGradeTan: 0.04, minBearingPa: 400_000, sweptClearanceM: 4 };
const cross: VehicleWay = { ...street, id: 'cross', way: path(0, 50) };
const crossing: CrowdCrossing = { id: 'crossing', priorityArcM: 50, yieldArcM: 50, priorityCorridorId: street.id, yieldCorridorId: cross.id,
  clearHalfSpanM: 8, stopMarginM: 2 };

function carrier(n: number): VehicleReading {
  return {
    address: address('carrier ' + n), medium: 'ground', material: { id: 'test', densityKgM3: 500, allowableStressPa: 10000,
      thicknessM: 0.01, lossMPerS: 0 },
    crew: { massKg: 60, occupiedHeightM: 1, occupiedWidthM: 0.6, reachM: 0.5, limbs: 4, breath: 'air' },
    occupants: 1, cargoKg: 30, cargoM3: 1, dimensions: { lengthM: 3 + n % 2, widthM: 2, heightM: 2 },
    parts: [], support: { kind: 'wheel', count: 4, contactM2: 0.2, radiusM: 0.4, rollingResistance: 0.03, drivenShare: 0.5 },
    drive: 'engine', station: 'yard', massKg: 160, speedMps: 5 + n % 4, distanceM: 500, durationS: 500 / (5 + n % 4),
    rangeM: 600, inputW: 500, heatW: 200, workW: 300, thrustN: 40, contactPa: 1000, maximumGradeTan: 0.1,
    movement: { turnsPerM: 0.4, shaftRevsPerS: 15, lampInputW: 5, driveWorkW: 300 },
  };
}

const journey = (n: number): VehicleJourney => ({
  address: address('journey ' + n), way: n % 2 ? street.id : cross.id, wanted: steps(n / 10),
  direction: n % 4 < 2 ? 1 : -1, lane: 0, gapM: 2, vehicle: carrier(n),
});

it('books 1,000 journeys with measured lane and crossing clearance', () => {
  const requests = Array.from({ length: 1000 }, (_, i) => journey(i));
  const result = prepareVehicleTraffic([street, cross], requests, [crossing]);
  expect(result).toMatchObject({ ok: true });
  if (!result.ok) return;
  const schedule = result.value;
  const reversed = prepareVehicleTraffic([cross, street], [...requests].reverse(), [crossing]);
  expect(reversed).toMatchObject({ ok: true, value: { journeys: schedule.journeys } });
  expect(schedule.journeys).toHaveLength(1000);
  expect(schedule.journeys.some(booked => booked.start > booked.wanted)).toBe(true);
  let earlierEnd = 0n;
  const crossingIntervals = schedule.journeys.map(booked => {
    const half = crossing.clearHalfSpanM + crossing.stopMarginM + booked.vehicle.dimensions.lengthM / 2 + booked.gapM;
    return { enter: booked.start + steps((50 - half) / booked.vehicle.speedMps),
      leave: booked.start + steps((50 + half) / booked.vehicle.speedMps) };
  }).sort((a, b) => a.enter < b.enter ? -1 : 1);
  for (const window of crossingIntervals) {
    expect(window.enter >= earlierEnd).toBe(true);
    earlierEnd = window.leave;
  }
  for (const booked of schedule.journeys) {
    const othersAtStart = schedule.at(booked.start);
    const own = othersAtStart.find(item => item.journey === booked.address)!;
    expect(own.address).toBe(booked.vehicle.address);
    const laneDistance = (arcM: number) => booked.direction === 1 ? arcM : 100 - arcM;
    for (const other of othersAtStart.filter(item => item.way === own.way && item.heading[1] === own.heading[1] && item.heading[2] === own.heading[2] && item !== own)) {
      expect(laneDistance(other.arcM)).toBeGreaterThanOrEqual(5 - 1e-8);
      const leader = schedule.journeys.find(candidate => candidate.address === other.journey)!;
      const time = (booked.end < leader.end ? booked.end : leader.end) - 1n;
      const moving = schedule.at(time).filter(item => item.journey === own.journey || item.journey === other.journey);
      expect(Math.abs(moving[0]!.arcM - moving[1]!.arcM)).toBeGreaterThanOrEqual(5 - 1e-8);
    }
  }
});

it('refuses a surveyed shoal and a surveyed wall before taking reservations', () => {
  const trip = journey(1);
  const train = { ...trip.vehicle, medium: 'rail' as const };
  expect(prepareVehicleTraffic([{ ...street, medium: 'rail', rail: true, maxGradeTan: 20 }],
    [{ ...trip, vehicle: train }], [])).toMatchObject({ ok: false, error: { law: 'gradient' } });
  const raised = { ...street.way.knots[1]!, positionM: [1e7 + 100, 50, 0] as [number, number, number], surfaceHeightM: 100 };
  expect(prepareVehicleTraffic([{ ...street, medium: 'rail', rail: true, way: { ...street.way, knots: [street.way.knots[0]!, raised] } }],
    [{ ...trip, vehicle: train }], [])).toMatchObject({ ok: false, error: { law: 'gradient' } });
  const boat = { ...trip.vehicle, medium: 'water' as const, draughtM: 1 };
  expect(prepareVehicleTraffic([{ ...street, medium: 'water', minWaterDepthM: 0.6 }],
    [{ ...trip, vehicle: boat }], [])).toMatchObject({ ok: false, error: { law: 'draught' } });
  expect(prepareVehicleTraffic([{ ...street, medium: 'water' }], [{ ...trip, vehicle: boat }], []))
    .toMatchObject({ ok: false, error: { kind: 'uncertified-way' } });
});

it('finds the same carrier a year later at the same relative place', () => {
  const first = journey(1);
  const next = { ...first, address: address('return'), wanted: first.wanted + YEAR_STEPS };
  const read = prepareVehicleTraffic([street], [next, first], []);
  expect(read.ok).toBe(true);
  if (!read.ok) return;
  const then = read.value.at(first.wanted + steps(5))[0]!;
  const again = read.value.at(next.wanted + steps(5))[0]!;
  expect(again).toEqual({ ...then, journey: next.address });
  expect(again.turns).toBeCloseTo(12);
  expect(again.shaftTurns).toBeCloseTo(75);
  expect(again.lampInputW).toBe(first.vehicle.movement.lampInputW);
});

it('holds a transfer for the incoming journey even when the outgoing way is clear', () => {
  const first = journey(3);
  const follow = { ...journey(4), after: [first.address], wanted: first.wanted + 1n };
  const reserved = prepareVehicleTraffic([street, cross], [follow, first], []);
  expect(reserved.ok).toBe(true);
  if (!reserved.ok) return;
  const [incoming, outgoing] = reserved.value.journeys;
  expect(outgoing!.start).toBe(incoming!.end);
  expect(prepareVehicleTraffic([street, cross], [follow], [])).toMatchObject({ ok: false, error: { kind: 'invalid-journey' } });
});
