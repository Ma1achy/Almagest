import { type Land, world, groundHeight, listOf, sheet, type Matter, matter } from '../../makers/land/planet-sites/land/ground/relief';
import { finestLevel, texelM, CELLS, direction, nodeAt } from '../../core/math/geometry/cube';
import { type Vector3, len } from '../../core/math/vec';
import { steep } from '../../kinds/land/planet/land/page';
import { type LivingSheet } from '../../makers/land/planet-sites/living/ground/relief';
import { growing } from '../../makers/land/planet-sites/living/ground/growing';

export function landing(land: Land, radiusM: number) {
  const terrain = world(land, radiusM), level = finestLevel(radiusM), texel = texelM(radiusM, level);
  const height = groundHeight(terrain, level), names = listOf(terrain);
  const middle = CELLS / 2 * 2 ** level;
  for (let grid = 1; grid * grid <= CELLS; grid *= 2) {
    for (let face = 0; face < 6; face++) for (let u = 1 - grid; u < grid; u += 2) for (let v = 1 - grid; v < grid; v += 2) {
      const x = middle * (1 + u / grid), y = middle * (1 + v / grid);
      const up: Vector3 = direction(face, nodeAt(level, x), nodeAt(level, y));
      const heightM = height(up);
      if (!Number.isFinite(heightM) || terrain.living && heightM <= 0) continue;
      const page = sheet(terrain, face, level, x - 1, y - 1, 3, 3);
      const rise = steep(terrain, face, level, page, 1, 1);
      if (len(rise) > 1) continue;
      const soil: Matter = { share: new Float64Array(names.length), loose: 0, cover: [0, 0, 0, 0] };
      matter(terrain, up, page, 4, rise, texel, soil);
      if (soil.water) continue;
      const climate = terrain.living && growing(terrain.living, up, page as LivingSheet, 4, rise, texel);
      if (land.grown && climate && !climate.grass && !climate.wood) continue;
      return { up, heightM, level, names, soil, climate, land };
    }
  }
  return undefined;
}
