import { failed, succeeded, type Result } from '../../../core/result';
import { rest, draughtOf, type Body, type Mass } from '../../../makers/built/towns/buildings/boat/float';
import type { VehicleRefusal } from '../../../makers/built/vehicles/record';
import type { ReadHull } from '../../../makers/built/vehicles/water';

export const readVehicleHull: ReadHull = ({ size, endWidthShare, massKg, gravityMS2, water }): Result<{ readonly draughtM: number }, VehicleRefusal> => {
  const { widthM, heightM, lengthM } = size;
  const station = (x: number, halfWidthM: number): Body['stations'][number] => ({
    x, p: [[-halfWidthM, 0], [halfWidthM, 0], [halfWidthM, heightM], [-halfWidthM, heightM]],
  });
  const hull: Body = { stations: [
    station(-lengthM / 2, widthM * endWidthShare / 2), station(0, widthM / 2),
    station(lengthM / 2, widthM * endWidthShare / 2),
  ] };
  const load: Mass[] = [{ m: massKg, at: [0, 0, heightM / 2], name: 'loaded hull' }];
  const pose = rest(hull, load, 0, { gravityMS2, densityKgM3: water.densityKgM3 });
  if (pose.sinks || !(pose.GM > 0))
    return failed({ kind: 'refused-vehicle', law: 'buoyancy', says: 'The loaded hull sinks or has no stable upright equilibrium.' });
  const draughtM = draughtOf(hull, pose);
  return draughtM < water.depthM ? succeeded({ draughtM })
    : failed({ kind: 'refused-vehicle', law: 'draught', says: 'The loaded hull would touch the bed.', actual: draughtM, limit: water.depthM, unit: 'm' });
};
