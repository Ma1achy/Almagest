import { failed, succeeded, type Result } from '../../../core/result';
import type { VehicleMedium, VehicleReading } from '../vehicles/record';
import type { CrowdCorridor, CrowdCrossing } from './crowd-plan';
import { greatCircleDistanceM } from './ground-sample';

export interface VehicleWay extends CrowdCorridor {
  readonly medium: VehicleMedium;
  readonly singleTrack?: boolean;
  readonly minWaterDepthM?: number;
  readonly maxGradeTan?: number;
  readonly minBearingPa?: number;
  readonly sweptClearanceM: number;
  readonly rail?: boolean;
}

export type VehicleWayFault =
  | { readonly kind: 'uncertified-way'; readonly way: string; readonly what: string }
  | { readonly kind: 'blocked-vehicle'; readonly way: string; readonly address: string; readonly law: 'width' | 'medium' | 'range' | 'bearing' | 'draught' | 'gradient' | 'rail' }
  | { readonly kind: 'invalid-crossing'; readonly crossing: string }
  | { readonly kind: 'unknown-way'; readonly way: string }
  | { readonly kind: 'invalid-journey'; readonly address: string; readonly says: string };

const surface = new Set<VehicleMedium>(['ground', 'rail', 'snow']);
const liquid = new Set<VehicleMedium>(['water', 'underwater']);

export function checkVehicleWay(way: VehicleWay, vehicle: VehicleReading, lengthM: number): Result<void, VehicleWayFault> {
  const { id, medium, halfWidthM, lanesPerDirection, sweptClearanceM, singleTrack } = way;
  const laneWidthM = halfWidthM * (singleTrack ? 2 : 1) / lanesPerDirection;
  if (![lengthM, halfWidthM, sweptClearanceM].every(n => Number.isFinite(n) && n > 0) ||
      !Number.isSafeInteger(lanesPerDirection) || lanesPerDirection < 1 || singleTrack && lanesPerDirection !== 1)
    return failed({ kind: 'uncertified-way', way: id, what: 'surveyed lanes and swept clearance' });
  const blocked = (law: Extract<VehicleWayFault, { kind: 'blocked-vehicle' }>['law']): Result<never, VehicleWayFault> =>
    failed({ kind: 'blocked-vehicle', way: id, address: vehicle.address, law });
  if (medium !== vehicle.medium) return blocked('medium');
  if (vehicle.dimensions.widthM >= laneWidthM || vehicle.dimensions.heightM > sweptClearanceM) return blocked('width');
  if (lengthM > vehicle.distanceM || vehicle.rangeM !== 'unbounded' && lengthM > vehicle.rangeM) return blocked('range');
  if (medium === 'rail' && !way.rail) return blocked('rail');
  if (surface.has(medium)) {
    const { maxGradeTan, minBearingPa } = way;
    if (maxGradeTan === undefined || minBearingPa === undefined || ![maxGradeTan, minBearingPa].every(n => Number.isFinite(n) && n >= 0))
      return failed({ kind: 'uncertified-way', way: id, what: 'bearing pressure and grade throughout the roadbed' });
    if (vehicle.contactPa === undefined || vehicle.contactPa > minBearingPa) return blocked('bearing');
    const { radiusM, knots } = way.way;
    const gradeExceeded = knots.slice(1).some((to, i) => {
      const from = knots[i]!;
      const slopeRunM = greatCircleDistanceM(from.positionM, to.positionM, radiusM);
      return Math.abs(to.surfaceHeightM - (to.figureRiseM ?? 0) - from.surfaceHeightM + (from.figureRiseM ?? 0)) > maxGradeTan * slopeRunM;
    });
    if (gradeExceeded || vehicle.maximumGradeTan === undefined || vehicle.maximumGradeTan < maxGradeTan) return blocked('gradient');
  }
  if (liquid.has(medium)) {
    if (way.minWaterDepthM === undefined || !Number.isFinite(way.minWaterDepthM))
      return failed({ kind: 'uncertified-way', way: id, what: 'least sounding across the swept channel' });
    if (vehicle.draughtM === undefined || vehicle.draughtM >= way.minWaterDepthM) return blocked('draught');
  }
  return succeeded(undefined);
}

export function checkCrossing(cross: CrowdCrossing, lengths: ReadonlyMap<string, number>): Result<void, VehicleWayFault> {
  const priorityM = lengths.get(cross.priorityCorridorId);
  const yieldM = lengths.get(cross.yieldCorridorId);
  if (priorityM === undefined || yieldM === undefined || cross.priorityCorridorId === cross.yieldCorridorId ||
      ![cross.priorityArcM, cross.yieldArcM, cross.clearHalfSpanM, cross.stopMarginM].every(Number.isFinite) ||
      cross.priorityArcM < 0 || cross.priorityArcM > priorityM || cross.yieldArcM < 0 || cross.yieldArcM > yieldM ||
      cross.clearHalfSpanM <= 0 || cross.stopMarginM < 0)
    return failed({ kind: 'invalid-crossing', crossing: cross.id });
  return succeeded(undefined);
}
