import { failed, succeeded, type Result } from '../../../../core/result';
import { build, explainFit } from '../../kit/build';
import type { VehicleAge } from '../../kit/life';
import type { Assembly, Bearing, Fitting, Role } from '../../kit/parts';
import type { SpaceWorkRecord, WorkPart, WorkPartKind } from './parts';

const roles: Record<WorkPartKind, Role> = {
  hull: 'hull', truss: 'frame', 'spin-ring': 'support', tether: 'support', dock: 'lock',
  tank: 'store', engine: 'drive', collector: 'collector', mirror: 'collector', radiator: 'radiator',
  farm: 'floor', yard: 'deck', shield: 'shield',
};

const supports: Partial<Record<WorkPartKind, Bearing>> = { 'spin-ring': 'spin', tether: 'tether' };
export const spins = (part: WorkPart) => supports[part.kind] === 'spin';

export function structural(part: WorkPart) {
  const role = roles[part.kind];
  return role === 'frame' || role === 'hull' || role === 'shield' || spins(part);
}

export function workFittings(
  parts: readonly WorkPart[], built: SpaceWorkRecord['foundedMoment'],
): Result<
  Assembly<WorkPart> & { readonly service: ReadonlyMap<string, VehicleAge> },
  { readonly kind: 'no-suitable-base'; readonly want: string; readonly reason: string }
> {
  const fittings = parts.map((part): Fitting<WorkPart> => ({
    id: part.id, count: part.count, role: roles[part.kind], materialId: part.materialId, shape: part,
    massKg: part.massKg, joints: part.joints, thermalisedW: Math.min(part.powerInW, part.heatInW),
    needs: { powerW: part.powerInW, heatW: part.heatInW },
    gives: { powerW: part.powerOutW, heatW: part.heatOutW },
    stress: part.workingStressPa === undefined ? undefined : { workingPa: part.workingStressPa, limitPa: part.strengthLimitPa },
    support: supports[part.kind],
  }));
  const made = build(fittings, { built, moment: built });
  if (!made.ok) {
    const fault = made.error;
    return failed({ kind: 'no-suitable-base', want: 'working assembly', reason: explainFit(fault) });
  }
  return succeeded(made.value);
}
