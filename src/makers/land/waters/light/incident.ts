import { add, dot, unit, type Vector3 } from '../../../../core/math/vec';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { EYE_WAVELENGTHS_UM } from '../../../../core/physics/light/filters/cones';
import { succeeded } from '../../../../core/result';
import type { Answer, Spot } from '../../../../universe/address/faces';
import type { LightOf } from '../../../shared/light/gives';
import { eastNorthAt } from '../compass';
import type { WaterReading } from '../face';
import { liquidLightShare } from './optics';

export interface WaterLight {
  readonly wavelengthsUm: Vector3;
  readonly incidentDirectNmgy: Vector3;
  readonly throughDirectNmgy: Vector3;
  readonly skyNmgy: Vector3;
  readonly angularRadiusRad: number;
  readonly sun: Vector3;
  readonly beamNmgy: Vector3;
}

export type WaterLightAt = (spot: Spot, water: WaterReading) => Answer<WaterLight | null>;

export const waterBands: Bands = { z: 0, channels: EYE_WAVELENGTHS_UM.map(um => [[um, 1]]) };

export function waterLightAt(light: Pick<LightOf, 'incident'>, spot: Spot, water: WaterReading): Answer<WaterLight | null> {
  const { liquidRecord } = water;
  if (!water.surfacePresent || !liquidRecord) return succeeded(null);
  const incident = light.incident({ ...spot, heightM: water.surfaceLevelM }, waterBands);
  if (!incident.ok) return incident;
  const up = water.levelUp ?? unit(spot.direction);
  const [east, north] = eastNorthAt(up);
  const normal = unit(add(add(up, east, -water.wave.slopeEast), north, -water.wave.slopeNorth));
  const incidentDirectNmgy: Vector3 = [0, 0, 0], throughDirectNmgy: Vector3 = [0, 0, 0];
  const beam = incident.value;
  const beamNmgy: Vector3 = [0, 0, 0];
  let angularRadiusRad = beam.angularRadiusRad;
  let sun: Vector3 = [...beam.sun], strongest = -1;
  for (const source of [beam, ...beam.others ?? []]) {
    const flux = (source.directNmgy[0]! + source.directNmgy[1]! + source.directNmgy[2]!) * (1 - source.shadow);
    if (flux > strongest) {
      strongest = flux;
      sun = [...source.sun];
      angularRadiusRad = source.angularRadiusRad;
      for (let band = 0; band < 3; band++) beamNmgy[band] = source.directNmgy[band]! * (1 - source.shadow);
    }
    const cosine = Math.max(0, dot(normal, source.sun));
    const projected = cosine * (1 - source.shadow);
    const transmitted = liquidLightShare(cosine, liquidRecord.refractiveIndex, water.ice.lightTransmissionShare);
    for (let band = 0; band < 3; band++) {
      const powerNmgy = projected * source.directNmgy[band]!;
      incidentDirectNmgy[band]! += powerNmgy;
      throughDirectNmgy[band]! += powerNmgy * transmitted;
    }
  }
  return succeeded({ wavelengthsUm: EYE_WAVELENGTHS_UM, incidentDirectNmgy, throughDirectNmgy, skyNmgy: beam.skyNmgy, sun, angularRadiusRad, beamNmgy });
}
