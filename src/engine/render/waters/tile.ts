import { CELLS, direction, nodeAt, texelM } from '../../../core/math/geometry/cube';
import { len, scale, unit, type Vector3 } from '../../../core/math/vec';
import { succeeded } from '../../../core/result';
import type { Waters } from '../../../makers/land/waters/gives';
import type { WaterLight, WaterLightAt } from '../../../makers/land/waters/light/incident';
import type { WaterReading } from '../../../makers/land/waters/face';
import type { Answer } from '../../../universe/address/faces';
import { GROUND_SIDE } from '../debug-picture/surface/sphere';
import type { GroundSamples } from '../matter/gives';

export interface WaterCorner {
  readonly reading: WaterReading;
  readonly clearanceM: number;
  readonly light?: WaterLight;
}

export interface WaterTile {
  readonly groundM: readonly Vector3[];
  readonly pointsM: Vector3[];
  readonly corners: readonly WaterCorner[];
  readonly raisedM?: readonly number[];
}

export type Bed = Pick<GroundSamples, 'tile' | 'above' | 'radiusM'> & Partial<Pick<GroundSamples, 'pointsM'>>;

const grid = ({ tile: { face, level, i, j } }: Bed): Vector3[] => {
  const at = (k: number, n: number) => nodeAt(level, (k + n / GROUND_SIDE) * CELLS), all: Vector3[] = [];
  for (let y = 0; y <= GROUND_SIDE; y++) for (let x = 0; x <= GROUND_SIDE; x++) all.push(direction(face, at(i, x), at(j, y)));
  return all;
};

export function seaCorner(way: Vector3, cellM: number, waters: Waters, lightAt?: WaterLightAt): Answer<WaterCorner> {
  const spot = { direction: way, cellM }, reading = waters.at(spot);
  if (!reading.ok) return reading;
  const light = lightAt ? lightAt(spot, reading.value) : succeeded(null);
  return light.ok ? succeeded({ reading: reading.value, clearanceM: 0, ...light.value && { light: light.value } }) : light;
}

export function waterTile(page: Bed, waters: Waters, lightAt?: WaterLightAt): Answer<WaterTile> {
  const cellM = texelM(page.radiusM, page.tile.level) * CELLS / GROUND_SIDE;
  const corners: WaterCorner[] = [];
  const pointsM: Vector3[] = [];
  const groundM: Vector3[] = [];
  for (const known of page.pointsM ?? grid(page)) {
    const way = unit(known), spot = { direction: way, cellM };
    const found = waters.at(spot);
    if (!found.ok) return found;
    const water = found.value;
    // source: OURS, the bed that the waters themselves read stands for ground that is not made yet, or never is under deep water
    const bedM = page.pointsM ? known : scale(way, page.radiusM + water.bedHeightM), groundRadiusM = len(bedM);
    groundM.push(bedM);
    // source: OURS, the corners give the mean sea of their place, for its waves are drawn in each pixel
    const surfaceRadiusM = page.radiusM + water.surfaceLevelM - water.wave.oscillationM;
    const clearanceM = water.surfacePresent
      ? surfaceRadiusM - groundRadiusM
      : Math.min(0, page.radiusM + water.stillLevelM - Math.max(groundRadiusM, page.radiusM + water.bedHeightM));
    const light = clearanceM > 0 && lightAt ? lightAt(spot, water) : succeeded(null);
    if (!light.ok) return light;
    corners.push({ reading: water, clearanceM, ...(light.value && { light: light.value }) });
    if (water.surfacePresent) {
      pointsM.push(scale(way, surfaceRadiusM));
    } else pointsM.push(bedM);
  }
  return succeeded({ groundM, pointsM, corners });
}
