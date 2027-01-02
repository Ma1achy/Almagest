import { jetPowerW, runDrive, tractiveWorkW } from './power';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Fitting, VehicleDrive, VehicleRefusal, VehicleSite } from './parts';
import type { VehicleMission, VehicleReading } from '../vehicles/record';

type DriveReading = Pick<VehicleReading, 'inputW' | 'workW' | 'heatW' | 'thrustN' | 'rangeM' | 'durationS'> & { readonly motor: Fitting };

export function driveVehicle(
  mission: VehicleMission, drive: VehicleDrive, site: VehicleSite, massKg: number,
  resistanceN: number, liftWorkW: number, controlsW: number, tractionLimitN: number,
): Result<DriveReading, VehicleRefusal> {
  const speedMps = mission.cruiseMps;
  const durationS = mission.distanceM / speedMps;
  const { maxThrustN, storesKg, kind } = drive;
  let inputLimitW = drive.inputLimitW;
  let energyJ = drive.energyJ;

  const air = site.air;
  const water = site.water;
  const inWater = mission.medium === 'water' || mission.medium === 'underwater';
  const ambientDensityKgM3 = inWater ? water?.densityKgM3 : air?.densityKgM3;
  const flowAlongMps = inWater ? water?.currentAlongMps : air?.windAlongMps;
  if (drive.dragAreaM2 > 0 && (ambientDensityKgM3 === undefined || flowAlongMps === undefined) && mission.medium !== 'vacuum')
    return failed({ kind: 'refused-vehicle', law: inWater ? 'water' : 'air', says: 'The drag calculation needs the medium density and flow.' });

  // source: Newtonian drag with given drag area C_D A, relative to the fluid.
  const relativeMps = speedMps - (flowAlongMps ?? 0);
  const dragN = 0.5 * (ambientDensityKgM3 ?? 0) * drive.dragAreaM2 * relativeMps * Math.abs(relativeMps);
  const thrustN = kind === 'rocket' ? massKg * site.gravityMS2 : Math.max(0, resistanceN + dragN);
  if (kind === 'drift' && (!air || air.windAlongMps !== speedMps))
    return failed({ kind: 'refused-vehicle', law: 'wind', says: 'A drifting balloon can travel only at the local wind speed.' });
  if (kind === 'wind') {
    const followingWindMps = (air?.windAlongMps ?? 0) - speedMps;
    if (!air || !(air.densityKgM3 > 0 && followingWindMps > 0 && drive.sailM2 && drive.sailM2 > 0))
      return failed({ kind: 'refused-vehicle', law: 'wind', says: 'A downwind sail needs wind faster than the requested ground speed.' });
    const sailForceN = 0.5 * air.densityKgM3 * drive.sailM2 * followingWindMps ** 2;
    inputLimitW = Math.min(inputLimitW, sailForceN * speedMps);
  }
  if (kind === 'current') {
    if (!inWater || !water || water.currentAlongMps < speedMps)
      return failed({ kind: 'refused-vehicle', law: 'current', says: 'The current cannot carry this vessel at the required speed.' });
    inputLimitW = Math.min(inputLimitW, Math.max(0, -dragN * speedMps));
  }
  if (kind === 'glide') {
    if (!(site.glideHeightM !== undefined && site.glideHeightM > 0))
      return failed({ kind: 'refused-vehicle', law: 'range', says: 'A glide needs starting height to pay for drag.' });
    energyJ = massKg * site.gravityMS2 * site.glideHeightM;
    inputLimitW = energyJ / durationS;
  }
  if (thrustN > maxThrustN || thrustN > tractionLimitN)
    return failed({ kind: 'refused-vehicle', law: 'thrust', says: 'The drive or contacts cannot deliver the required thrust.',
      actual: thrustN, limit: Math.min(maxThrustN, tractionLimitN), unit: 'N' });

  // source: Momentum thrust F = mass flow times exhaust speed. Jet kinetic power is F times exhaust speed over two.
  const exhaustMps = drive.exhaustMps ?? 0;
  if (kind === 'rocket' && !(exhaustMps > 0))
    return failed({ kind: 'refused-vehicle', law: 'thrust', says: 'A rocket needs a measured exhaust speed.' });
  const workW = kind === 'rocket' ? jetPowerW(thrustN, exhaustMps) : tractiveWorkW(thrustN, speedMps, liftWorkW);
  const balance = runDrive({ ...drive, inputLimitW }, workW, controlsW);
  if (!balance.ok) {
    const { kind: law, actualW, limitW } = balance.error;
    const says = law === 'heat' ? 'The machine cannot reject its waste heat.'
      : 'The available power cannot provide the required work and cabin services.';
    return failed({ kind: 'refused-vehicle', law, says, actual: actualW, limit: limitW, unit: 'W' });
  }
  const { inputW, heatW } = balance.value;

  const massFlowKgS = kind === 'rocket' ? thrustN / exhaustMps : 0;
  const sourceEnduranceS = inputW > 0 ? energyJ / inputW : Infinity;
  const propellantEnduranceS = massFlowKgS > 0 ? storesKg / massFlowKgS : Infinity;
  const rangeM = speedMps * Math.min(sourceEnduranceS, propellantEnduranceS);
  if (rangeM < mission.distanceM)
    return failed({ kind: 'refused-vehicle', law: 'range', says: 'Energy or propellant runs out before the end of the journey.',
      actual: rangeM, limit: mission.distanceM, unit: 'm' });
  return succeeded({ motor: balance.value.drive, inputW, workW, heatW, thrustN, rangeM: Number.isFinite(rangeM) ? rangeM : 'unbounded', durationS });
}
