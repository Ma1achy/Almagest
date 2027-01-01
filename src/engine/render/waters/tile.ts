import { CELLS, texelM } from '../../../core/math/geometry/cube';
import { eastNorthAt } from '../../../makers/land/waters/compass';
import { add, len, scale, unit, type Vector3 } from '../../../core/math/vec';
import { succeeded } from '../../../core/result';
import type { Waters } from '../../../makers/land/waters/gives';
import type { WaterLight, WaterLightAt } from '../../../makers/land/waters/light/incident';
import type { WaterReading } from '../../../makers/land/waters/face';
import type { Answer } from '../../../universe/address/faces';
import { GROUND_SIDE } from '../debug-picture/surface/sphere';
import type { GroundSamples } from '../matter/gives';

interface WaterCorner {
  readonly reading: WaterReading;
  readonly clearanceM: number;
  readonly light?: WaterLight;
}

export interface WaterTile {
  readonly groundM: readonly Vector3[];
  readonly pointsM: Vector3[];
  readonly corners: readonly WaterCorner[];
}

export function waterTile(page: GroundSamples, waters: Waters, lightAt?: WaterLightAt): Answer<WaterTile> {
  const cellM = texelM(page.radiusM, page.tile.level) * CELLS / GROUND_SIDE;
  const corners: WaterCorner[] = [];
  const pointsM: Vector3[] = [];
  for (const groundM of page.pointsM) {
    const direction = unit(groundM);
    const spot = { direction, cellM };
    const found = waters.at(spot);
    if (!found.ok) return found;
    const water = found.value;
    const groundRadiusM = len(groundM);
    const figureM = page.radiusM + (water.figureRiseM ?? 0), surfaceRadiusM = figureM + water.surfaceLevelM;
    const clearanceM = water.surfacePresent
      ? surfaceRadiusM - groundRadiusM
      : Math.min(0, figureM + water.stillLevelM - Math.max(groundRadiusM, figureM + water.bedHeightM));
    const light = clearanceM > 0 && lightAt ? lightAt(spot, water) : succeeded(null);
    if (!light.ok) return light;
    corners.push({ reading: water, clearanceM, ...(light.value && { light: light.value }) });
    if (water.surfacePresent) {
      const [east, north] = eastNorthAt(direction);
      const sideways = add(scale(east, water.wave.horizontalEastM), scale(north, water.wave.horizontalNorthM));
      pointsM.push(add(scale(direction, surfaceRadiusM), sideways));
    } else pointsM.push(groundM);
  }
  return succeeded({ groundM: page.pointsM, pointsM, corners });
}
