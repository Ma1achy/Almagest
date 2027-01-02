import { eastNorth } from '../../../../../core/physics/frames/stand';
import type { districts } from '../district';
import { CELLS, faceOf, levelForCellM } from '../../../../../core/math/geometry/cube';
import { two } from '../../../../../core/math/det';
import type { Vector3 } from '../../../../../core/math/vec';
import { succeeded } from '../../../../../core/result';
import { groundFootprint, type FootprintCell } from './footprint';
import { BoundedMap } from '../../../../../core/memory/cache';
import { middleReliefM, sheet, type World } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { COVER_LENGTH_M, type Skin } from '../../../../../makers/land/planet-sites/land/ground/skin';
import { WIDEST_STREWN_M } from '../../../../../makers/land/planet-sites/made/strewn';
import { body } from '../../../../../makers/land/terrain/history/ground/surface';
import type { World as Weather } from '../../../../../makers/land/terrain/history/world';
import type { Answer } from '../../../../../universe/address/faces';
import { steep } from '../page';

function pageRound(radiusM: number, d: Vector3, cellM: number) {
  const level = levelForCellM(radiusM, cellM), { face, u, v } = faceOf(d), half = CELLS / 2 * two(level);
  return [face, level, (u + 1) * half - 1, (v + 1) * half - 1] as const;
}
export const reliefOf = (terrain: World, d: Vector3, cellM: number): number => middleReliefM(terrain, ...pageRound(terrain.radiusM, d, cellM));

export function elevation(terrain: World, d: Vector3, cellM: number) {
  const at = pageRound(terrain.radiusM, d, cellM), [face, level] = at, page = sheet(terrain, ...at, 3, 3);
  return { page, heightM: page.h[4]!, rise: steep(terrain, face, level, page, 1, 1), level };
}

const KEPT_SKINS = 1024;

export function weatheringOf(radiusM: number, weather: Weather, { sample }: ReturnType<typeof districts>) {
  // source: OURS, the stuff and the colours of a skin belong to its district, and every height under a foot asks for the same few
  const kept = new BoundedMap<string, Skin>(KEPT_SKINS);
  function skinOf(cell: FootprintCell): Answer<Skin> {
    const known = kept.get(cell.key);
    if (known) return succeeded(known);
    const district = sample(cell);
    if (!district.ok) return district;
    const { seed, centre, gradient, hollow, exposure, water } = district.value, [east, north] = eastNorth(centre);
    const skin: Skin = { centre, east, north, reachM: cell.reachM / 0.8, gradient, hollow,
      rock: body(exposure.rock, seed, weather.p), state: exposure.state, depthM: water.surfacePresent ? water.depthM : 0 };
    kept.set(cell.key, skin);
    return succeeded(skin);
  }
  return function* (d: Vector3, widthM: number, cellM: number): Generator<void, Answer<Skin[]>> {
    const skins: Skin[] = [];
    if (2 * cellM >= COVER_LENGTH_M) return succeeded(skins);
    for (const cell of groundFootprint(radiusM, d, widthM + WIDEST_STREWN_M, WIDEST_STREWN_M)) {
      yield;
      const skin = skinOf(cell);
      if (!skin.ok) return skin;
      skins.push(skin.value);
    }
    return succeeded(skins);
  };
}
