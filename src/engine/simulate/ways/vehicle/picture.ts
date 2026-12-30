import { add, scale } from '../../../../core/math/vec';
import { failed, succeeded } from '../../../../core/result';
import type { LightFlow, VehiclePicture } from '../../../../makers/built/vehicles/gives';
import { greatCircleDistanceM } from '../../../../makers/built/ways/ground-sample';
import type { MovingVehicle } from '../../../../makers/built/ways/vehicle-traffic';
import type { VehicleWay } from '../../../../makers/built/ways/vehicle-way';
import type { Answer, Spot } from '../../../../universe/address/faces';

export function pictureOfVehicles(
  traffic: readonly MovingVehicle[], corridors: readonly VehicleWay[], spot: Spot,
): Answer<VehiclePicture> {
  const { direction, cellM } = spot;
  if (!(cellM > 0 && Number.isFinite(cellM)) || !direction.every(Number.isFinite) || !direction.some(n => n !== 0))
    return failed({ kind: 'outside-law', law: 'vehicle cell', says: 'Use a nonzero direction and a positive cell size in metres.' });
  const ways = new Map(corridors.map(corridor => [corridor.id, corridor.way.radiusM]));
  const flow = new Map<string, LightFlow>();
  const carriers: VehiclePicture['carriers'][number][] = [];
  const parts: MovingVehicle[] = [];
  let count = 0;
  for (const carrier of traffic) {
    const { way, positionM, lampInputW, driveWorkW, parts: fittings, ...rest } = carrier;
    if (greatCircleDistanceM(direction, positionM, ways.get(way)!) > cellM / 2) continue;
    count++;
    const unit = fittings.find(part => part.kind === 'frame');
    const spanM = Math.max(unit?.widthM ?? 0, unit?.heightM ?? 0);
    const smallestM = fittings.reduce((small, part) => Math.min(small, part.radiusM ?? part.widthM ?? small), spanM);
    if (cellM <= smallestM && smallestM > 0) parts.push(carrier);
    else if (cellM <= spanM) carriers.push({ ...rest, way, positionM, lampInputW, driveWorkW });
    else {
      const prior = flow.get(way);
      flow.set(way, prior ? { way, count: prior.count + 1, positionM: add(prior.positionM, positionM),
        lampInputW: prior.lampInputW + lampInputW, driveWorkW: prior.driveWorkW + driveWorkW }
        : { way, count: 1, positionM, lampInputW, driveWorkW });
    }
  }
  return succeeded({ count, flow: [...flow.values()].map(group => ({ ...group, positionM: scale(group.positionM, 1 / group.count) })), carriers, parts });
}
