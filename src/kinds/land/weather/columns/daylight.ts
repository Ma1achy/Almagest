import { scale } from '../../../../core/math/vec';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { succeeded } from '../../../../core/result';
import type { Clouds } from '../../../../engine/render/volume/clouds/gives';
import { illuminate } from '../../../../engine/render/volume/clouds/illumination';
import { through } from '../../../../engine/render/volume/clouds/transport';
import type { Spot } from '../../../../universe/address/faces';

export function daylight(clouds: Clouds, spot: Spot, bands: Bands) {
  const opened = clouds.column(spot);
  if (!opened.ok) return opened;
  const column = opened.value;
  const { cellM, heightM = 0 } = spot;
  const medium = column.sample(heightM - cellM / 2, heightM + cellM / 2);
  const result = illuminate(column, medium, heightM, scale(column.up, -1), bands);
  if (!result.ok) return result;
  const { shadows, samples, incident, sourceNmgySr, directNmgy, downNmgy } = result.value;
  const { opticalDepth, direct, down } = through(medium, cellM);
  const firstNmgySr = scale(result.value.firstNmgySr, 1 - direct);
  const diffuseNmgySr = scale(result.value.diffuseNmgySr, 1 - direct);
  return succeeded({ opticalDepth, fogDepthM: column.fogDepthM, firstNmgySr, diffuseNmgySr, transmission: direct, totalTransmission: down,
    downNmgy, directNmgy, shadows, samples: samples + 1, scatteredNmgySr: scale(sourceNmgySr, 1 - direct),
    sun: incident.sun, skyNmgy: incident.skyNmgy, beams: [incident, ...incident.others ?? []].map(
      ({ sun, directNmgy, shadow }) => ({ sun, directNmgy, shadow })), echoes: incident.echoes, surfaceReflection: column.surfaceReflection });
}
