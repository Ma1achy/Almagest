import { CELLS, direction, finestLevel, nodeAt, texelM } from '../core/cube';
import { systemFrames } from '../engine/body/scene';
import { outward, placed } from '../engine/body/system';
import { len, type V3 } from '../journey/vec';
import { steep } from '../kinds/planet/land/page';
import { groundHeight, listOf, matter, sheet, world, type Land, type Matter } from '../kinds/planet/land/relief';
import { growing, type LivingSheet } from '../kinds/planet/living/relief';
import type { Moment } from '../universe/clock';
import { places } from '../universe/systems/orbit';
import type { FlightSystem } from './flight-systems';

export function overPlanet({ system, frame, planet }: FlightSystem, moment: Moment) {
  const centreM = outward(system)(places(system, moment).get(planet.id)!);
  const scene = placed(system, frame, moment, centreM, undefined, planet.id);
  const ground = systemFrames(scene).solid.find(b => b.frame.id === frame.id + '/' + planet.id)!.ground;
  return { ground, sphere: scene.spheres.find(b => b.id === planet.id)! };
}

export function landing(land: Land, radiusM: number) {
  const terrain = world(land, radiusM), level = finestLevel(radiusM), texel = texelM(radiusM, level);
  const height = groundHeight(terrain, level), names = listOf(terrain);
  const middle = CELLS / 2 * 2 ** level;
  for (let grid = 1; grid * grid <= CELLS; grid *= 2) {
    for (let face = 0; face < 6; face++) for (let u = 1 - grid; u < grid; u += 2) for (let v = 1 - grid; v < grid; v += 2) {
      const x = middle * (1 + u / grid), y = middle * (1 + v / grid);
      const up: V3 = direction(face, nodeAt(level, x), nodeAt(level, y));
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
