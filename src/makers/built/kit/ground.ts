import { stressPa } from './strain';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Support, SurfaceSupport, VehicleMedium, VehicleRefusal, VehicleSite } from './parts';

export function surfaceSupport(
  support: SurfaceSupport | Extract<Support, { kind: 'landing-leg' }>, medium: VehicleMedium,
  site: VehicleSite, massKg: number,
): Result<{ readonly contactPa: number; readonly resistanceN: number; readonly tractionLimitN: number; readonly maximumGradeTan: number }, VehicleRefusal> {
  const ground = site.ground;
  if (!ground) return failed({ kind: 'refused-vehicle', law: 'bearing', says: 'This carrier needs a ground bearing measurement.' });
  if (medium === 'rail' && !ground.rail)
    return failed({ kind: 'refused-vehicle', law: 'rail', says: 'The chosen way has no rails.' });
  const grade = Math.abs(ground.gradeTan);
  // source: Resolve weight into normal and uphill forces on a grade; Coulomb traction on the driven contacts.
  const weightN = massKg * site.gravityMS2;
  const normalN = weightN / Math.hypot(1, grade);
  const contactPa = stressPa(weightN, support.count * support.contactM2);
  if (contactPa > ground.bearingPa)
    return failed({ kind: 'refused-vehicle', law: 'bearing', says: 'The loaded contacts exceed the bearing pressure of this way.',
      actual: contactPa, limit: ground.bearingPa, unit: 'Pa' });
  const rollingResistance = support.kind === 'landing-leg' ? 0 : support.rollingResistance;
  const traction = support.kind === 'landing-leg' ? ground.traction : ground.traction * support.drivenShare;
  const gripGradeTan = Math.max(0, traction - rollingResistance);
  if (grade > gripGradeTan)
    return failed({ kind: 'refused-vehicle', law: 'gradient', says: 'The grade exceeds the grip of the loaded contacts.',
      actual: grade, limit: gripGradeTan, unit: 'rise/run' });
  return succeeded({ contactPa, resistanceN: normalN * (grade + rollingResistance), tractionLimitN: normalN * traction, maximumGradeTan: grade });
}
