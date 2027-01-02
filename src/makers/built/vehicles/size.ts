import { draw, byName } from '../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../core/result';
import type { VehicleCraft, VehicleMission, VehicleReading, VehicleRefusal } from './record';

export type VehicleSize = VehicleReading['dimensions'] & { readonly frameKg: number; readonly bareMassKg: number; readonly rows: number; readonly seatsAcross: number };

export function sizeVehicle(seed: number, mission: VehicleMission, craft: VehicleCraft): Result<VehicleSize, VehicleRefusal> {
  const { cargoKg, cargoM3, occupants, crew } = mission;
  const { material, maxLengthM, maxWidthM, maxHeightM, cargoHeightM, otherDryMassKg, lifeSupport, lampInputW } = craft;
  const positive = [crew.massKg, crew.occupiedWidthM, crew.occupiedHeightM, crew.reachM, maxLengthM, maxWidthM,
    maxHeightM, cargoHeightM, material.densityKgM3, material.thicknessM, material.allowableStressPa, mission.distanceM, mission.cruiseMps];
  const amounts = [cargoKg, cargoM3, otherDryMassKg, material.lossMPerS, lampInputW, ...lifeSupport ? [lifeSupport.enduranceS, lifeSupport.inputW] : []];
  if (!positive.every(n => Number.isFinite(n) && n > 0) || !amounts.every(n => Number.isFinite(n) && n >= 0) ||
    !Number.isSafeInteger(occupants) || occupants < 0 || !Number.isSafeInteger(crew.limbs) || crew.limbs < 0 || !material.id)
    return failed({ kind: 'refused-vehicle', law: 'dimensions', says: 'Supply positive finite dimensions and whole nonnegative counts.' });
  if (occupants > 0 && crew.limbs === 0)
    return failed({ kind: 'refused-vehicle', law: 'controls', says: 'This control arrangement needs a limb within reach.' });

  const skinM = material.thicknessM;
  const innerMaxWidthM = maxWidthM - 2 * skinM;
  const maxSeatsAcross = Math.floor(innerMaxWidthM / crew.occupiedWidthM);
  if (innerMaxWidthM <= 0 || occupants > 0 && maxSeatsAcross < 1)
    return failed({ kind: 'refused-vehicle', law: 'craft', says: 'The available span cannot fit the shell and crew.' });

  const key = byName(seed, 'individual', mission.address);
  const placesAcross = occupants > 0 ? Math.ceil(Math.sqrt(occupants)) : 0;
  const seatsAcross = Math.min(placesAcross, maxSeatsAcross);
  const rows = occupants > 0 ? Math.ceil(occupants / seatsAcross) : 0;
  const loadWidthM = cargoM3 > 0 ? Math.sqrt(cargoM3 / cargoHeightM) : 0;
  const innerWidthM = Math.min(innerMaxWidthM, Math.max(crew.occupiedWidthM, seatsAcross * crew.occupiedWidthM, loadWidthM));
  const innerHeightM = Math.max(occupants > 0 ? crew.occupiedHeightM : 0, cargoHeightM);
  const cargoLengthM = cargoM3 / (innerWidthM * innerHeightM);
  const occupiedLengthM = (rows + Number(occupants > 0)) * crew.occupiedWidthM + cargoLengthM;
  const widthM = innerWidthM + 2 * skinM;
  const heightM = innerHeightM + 2 * skinM;
  const minLengthM = Math.max(widthM, occupiedLengthM + 2 * skinM);
  if (minLengthM > maxLengthM || heightM > maxHeightM)
    return failed({ kind: 'refused-vehicle', law: 'craft', says: 'This workshop cannot make a shell long or tall enough for the load.' });

  const spareLengthM = Math.max(0, Math.min(maxLengthM, minLengthM + crew.occupiedWidthM) - minLengthM);
  const lengthM = minLengthM + draw(key, 'vehicle.frame-length') * spareLengthM;
  const innerLengthM = lengthM - 2 * skinM;
  const shellM3 = lengthM * widthM * heightM - innerLengthM * innerWidthM * innerHeightM;
  const frameKg = shellM3 * material.densityKgM3 + otherDryMassKg;
  const bareMassKg = frameKg + cargoKg + occupants * crew.massKg;
  return Number.isFinite(bareMassKg) && bareMassKg > 0
    ? succeeded({ lengthM, widthM, heightM, frameKg, bareMassKg, rows, seatsAcross })
    : failed({ kind: 'refused-vehicle', law: 'dimensions', says: 'The shell and load must have a finite positive mass.' });
}
