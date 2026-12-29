import type { Support, VehicleDrive, VehicleMission, VehiclePart } from './record';
import type { VehicleSize } from './size';

export function vehicleParts(
  { crew, occupants, cargoM3, cargoKg, medium }: VehicleMission, size: VehicleSize,
  support: Support, drive: VehicleDrive, cabin: boolean, lampInputW: number, envelopeRadiusM?: number,
): VehiclePart[] {
  const { widthM, heightM, rows, seatsAcross } = size;
  const parts: VehiclePart[] = [{ kind: 'frame', count: 1, widthM, heightM }];
  const running: VehiclePart = 'count' in support
    ? { kind: support.kind, count: support.count, radiusM: support.radiusM, areaM2: support.contactM2 }
    : 'areaM2' in support ? { kind: support.kind, count: 1, areaM2: support.areaM2 }
      : { kind: support.kind, count: 1, radiusM: envelopeRadiusM };
  parts.push(running);
  for (let seat = 0; seat < occupants; seat++) {
    const row = Math.floor(seat / seatsAcross);
    const column = seat % seatsAcross;
    parts.push({ kind: 'crew-place', count: 1, widthM: crew.occupiedWidthM, heightM: crew.occupiedHeightM,
      positionM: [(row - (rows - 1) / 2) * crew.occupiedWidthM, (column - (seatsAcross - 1) / 2) * crew.occupiedWidthM, 0] });
  }
  if (occupants > 0) {
    parts.push({ kind: 'door', count: 1, widthM: crew.occupiedWidthM, heightM: crew.occupiedHeightM },
      { kind: 'controls', count: 1, positionM: [-(rows - 1) * crew.occupiedWidthM / 2 - Math.min(crew.reachM, crew.occupiedWidthM), 0, 0] });
  }
  if (cargoM3 > 0 || cargoKg > 0) parts.push({ kind: 'load-place', count: 1 });
  if (cabin) parts.push({ kind: 'cabin', count: 1, widthM, heightM });
  if (lampInputW > 0) parts.push({ kind: 'lamp', count: 1 });
  if (drive.kind === 'wind') parts.push({ kind: 'sail', count: 1, areaM2: drive.sailM2 });
  else if (drive.kind === 'rocket') parts.push({ kind: 'nozzle', count: 1 });
  else if (drive.kind !== 'current' && drive.kind !== 'drift' && drive.kind !== 'glide' && support.kind !== 'rotor')
    parts.push({ kind: medium === 'water' || medium === 'underwater' || medium === 'air' || medium === 'thin-air' ? 'screw' : 'drivetrain', count: 1 });
  return parts;
}
