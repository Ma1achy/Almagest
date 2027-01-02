import { each } from '../../../../core/math/geometry/components';
import { axisOf, faceOf } from '../../../../core/math/geometry/cube';
import { len, scale, sub, unit, type Vector3 } from '../../../../core/math/vec';
import { failed, succeeded } from '../../../../core/result';
import type { AtmosphericBox, CloudBrick, Medium } from '../../../../engine/render/volume/clouds/gives';
import { weatherSurfaceM } from '../../../../makers/shared/particles/cover';
import type { Waters } from '../../../../makers/land/waters/gives';
import type { Weather } from '../../../../makers/land/weather/gives';
import type { Answer } from '../../../../universe/address/faces';
import { VT_STORED } from '../../../../universe/web/lattice';
import { sampledRelief } from './wave-samples';
import { parcels, type ParcelReader } from './parcels';
import { condensate } from './condensate';

function meanCell(weather: Weather, seed: number, start: Vector3, size: Vector3, radiusM: number, cellM: number,
  resolve: ReturnType<typeof sampledRelief>, waters?: Waters, read?: ParcelReader): Answer<Medium> {
  let water = 0, ice = 0, extinction = 0, rain = 0, dust = 0, cover = 0;
  let weightedRadiusUm = 0, weightedIndex = 0;
  const centreM = each(axis => start[axis]! + size[axis]! / 2);
  const distanceM = len(centreM);
  if (!distanceM) return failed({ kind: 'outside-law', law: 'cloud brick', says: 'Divide a cell spanning the whole atmosphere at the body centre.' });
  const up = unit(centreM, distanceM);
  const widthM = cellM / 2;
  const axis = axisOf(faceOf(up).face);
  const halfM = Math.hypot(...each(i => size[i]! * up[i]!)) / 2;
  if (!waters && distanceM + halfM <= radiusM) return succeeded({
    waterKgM3: 0, iceShare: 0, extinctionPerKm: 0, rainPerKm: 0, cover: 0, dustOpticalDepth: 0, radiusUm: 0, refractiveIndex: 0,
  });
  for (let child = 0; child < 4; child++) {
    const pointM: Vector3 = [...centreM];
    for (let i = 0; i < 2; i++) {
      const along = (axis + 1 + i) % 3;
      pointM[along] = centreM[along]! + size[along]! * ((child >> i & 1) ? 0.25 : -0.25);
    }
    const direction = unit(pointM);
    const spot = { direction, cellM: widthM };
    const bed = waters?.at(spot);
    if (bed && !bed.ok) return bed;
    const surfaceM = bed ? radiusM + weatherSurfaceM(bed.value) : radiusM;
    const sample = weather.at({ ...spot, heightM: 0 }, 'sustained');
    if (!sample.ok) return sample;
    const heightM = distanceM - surfaceM;
    const place = { seed, surfaceM: scale(direction, surfaceM), cellM: widthM };
    const local = resolve(sample.value, spot, waters, surfaceM - radiusM);
    if (!local.ok) return local;
    const amount = condensate(local.value, place, heightM - halfM, heightM + halfM, parcels(local.value, read), 2);
    const weight = amount.rainPerKm + amount.extinctionPerKm;
    weightedRadiusUm += weight * amount.radiusUm;
    weightedIndex += weight * amount.refractiveIndex;
    water += amount.waterKgM3;
    ice += amount.waterKgM3 * amount.iceShare;
    extinction += amount.extinctionPerKm;
    rain += amount.rainPerKm;
    dust += amount.dustOpticalDepth;
    cover += amount.cover;
  }
  const weight = rain + extinction;
  // source: four parallel beams, each with two shape samples and one integrated column of condensate.
  return succeeded({ waterKgM3: water / 4, iceShare: water ? ice / water : 0, extinctionPerKm: extinction / 4,
    rainPerKm: rain / 4, cover: cover / 4, dustOpticalDepth: dust / 4,
    radiusUm: weight ? weightedRadiusUm / weight : 0, refractiveIndex: weight ? weightedIndex / weight : 0 });
}

export function cloudBrick(weather: Weather, seed: number, box: AtmosphericBox, cellM: number, waters?: Waters, read?: ParcelReader): Answer<CloudBrick> {
  const { leastM, mostM, radiusM } = box;
  const spanM = sub(mostM, leastM);
  const cells = each(axis => Math.ceil(spanM[axis]! / cellM));
  const count = cells[0] * cells[1] * cells[2];
  if (!(cellM > 0 && Number.isFinite(cellM)) || !spanM.every(width => width > 0 && Number.isFinite(width))
      || !(count > 0 && count <= VT_STORED ** 3)) {
    return failed({ kind: 'outside-law', law: 'cloud brick', says: 'Give increasing corners and a positive cell width in metres. Ask for at most ' + VT_STORED ** 3 + ' cells.' });
  }
  if (radiusM === undefined) return failed({ kind: 'part-not-in-yet', what: 'reference radius of the atmosphere in metres' });
  if (!(radiusM > 0 && Number.isFinite(radiusM))) return failed({ kind: 'outside-law', law: 'cloud brick', says: 'Give a positive radius in metres.' });
  const waterKgM3 = new Float32Array(count), iceShare = new Float32Array(count);
  const extinctionPerKm = new Float32Array(count), dustOpticalDepth = new Float32Array(count);
  const rainPerKm = new Float32Array(count), radiusUm = new Float32Array(count);
  const cover = new Float32Array(count), refractiveIndex = new Float32Array(count);
  const resolve = sampledRelief(weather);
  let index = 0;
  for (let z = 0; z < cells[2]; z++) for (let y = 0; y < cells[1]; y++) for (let x = 0; x < cells[0]; x++, index++) {
    const grid = [x, y, z];
    const start = each(axis => leastM[axis]! + grid[axis]! * cellM);
    const size = each(axis => Math.min(cellM, mostM[axis]! - start[axis]!));
    const mean = meanCell(weather, seed, start, size, radiusM, cellM, resolve, waters, read);
    if (!mean.ok) return mean;
    const amount = mean.value;
    rainPerKm[index] = amount.rainPerKm;
    cover[index] = amount.cover;
    radiusUm[index] = amount.radiusUm;
    refractiveIndex[index] = amount.refractiveIndex;
    waterKgM3[index] = amount.waterKgM3;
    iceShare[index] = amount.iceShare;
    extinctionPerKm[index] = amount.extinctionPerKm;
    dustOpticalDepth[index] = amount.dustOpticalDepth;
  }
  return succeeded({ cells, waterKgM3, iceShare, extinctionPerKm, dustOpticalDepth, rainPerKm, radiusUm, refractiveIndex, cover });
}
