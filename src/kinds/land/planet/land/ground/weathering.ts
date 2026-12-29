import { CELLS, faceOf, finestLevel, texelM } from '../../../../../core/math/geometry/cube';
import { log2, two } from '../../../../../core/math/det';
import { across, cross, dot, len, type Vector3 } from '../../../../../core/math/vec';
import { byName } from '../../../../../core/random/chain';
import { succeeded } from '../../../../../core/result';
import { groundFootprint } from './footprint';
import type { Climate } from '../../../../../makers/land/climate/gives';
import type { Minerals } from '../../../../../makers/land/minerals/gives';
import type { Waters } from '../../../../../makers/land/waters/gives';
import { coverOf } from '../../../../../makers/land/planet-sites/land/ground/cover';
import { sheet, type World } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { COVER_LENGTH_M, type Skin } from '../../../../../makers/land/planet-sites/land/ground/skin';
import { WIDEST_STREWN_M } from '../../../../../makers/land/planet-sites/made/strewn';
import { body } from '../../../../../makers/land/terrain/history/ground/surface';
import type { World as Weather } from '../../../../../makers/land/terrain/history/world';
import type { Answer } from '../../../../../universe/address/faces';
import { groundPart } from '../../../../../universe/address/place-key';
import { steep } from '../page';

export function elevation(terrain: World, d: Vector3, cellM: number) {
  const { radiusM } = terrain;
  const level = Math.min(finestLevel(radiusM), Math.max(0, Math.round(log2(texelM(radiusM, 0) / cellM))));
  const { face, u, v } = faceOf(d), half = CELLS / 2 * two(level);
  const page = sheet(terrain, face, level, (u + 1) * half - 1, (v + 1) * half - 1, 3, 3);
  return { page, heightM: page.h[4]!, rise: steep(terrain, face, level, page, 1, 1), level };
}

export function weatheringOf(terrain: World, weather: Weather,
  minerals: Minerals, climate: Answer<Climate>, waters: Answer<Waters>) {
  const { radiusM, seed } = terrain;
  return (d: Vector3, widthM: number, cellM: number): Answer<Skin[]> => {
    const skins: Skin[] = [];
    if (2 * cellM >= COVER_LENGTH_M) return succeeded(skins);
    if (!climate.ok) return climate;
    if (!waters.ok) return waters;
    const cells = groundFootprint(radiusM, d, widthM + WIDEST_STREWN_M, WIDEST_STREWN_M);
    for (const { tile, dir, reachM } of cells) {
      const { page, heightM, rise, level } = elevation(terrain, dir, reachM);
      const spot = { direction: dir, heightM, cellM: reachM };
      const rock = minerals.at(spot);
      if (!rock.ok) return rock;
      const air = climate.value.at(spot);
      if (!air.ok) return air;
      const water = waters.value.at(spot);
      if (!water.ok) return water;
      const { annualRainMYr, seaLevelKelvin, warmestMonthKelvin, coldestMonthKelvin, windMS, windSpeedMS } = air.value;
      const local = { ...weather, gust: windSpeedMS > 0 && !water.value.surfacePresent ? weather.gust : 0,
        rain: annualRainMYr, T: seaLevelKelvin, yT: (warmestMonthKelvin - coldestMonthKelvin) / 2,
        age: Math.min(weather.age, rock.value.formation.crustAgeGyr * 1e9) };
      const east = across(dir), north = cross(dir, east);
      const h = page.h;
      const hollow = ((h[1]! + h[3]! + h[5]! + h[7]!) / 4 - heightM) / texelM(radiusM, level);
      const cover = coverOf(local, rock.value, heightM, len(rise), {
        gx: dot(rise, east), gy: dot(rise, north), hollow, rise: -hollow,
        wx: windSpeedMS > 0 ? dot(windMS, east) / windSpeedMS : 0,
        wy: windSpeedMS > 0 ? dot(windMS, north) / windSpeedMS : 0,
        sand: (rock.value.minerals.quartz ?? 0) * rock.value.matter.coatShare,
        sink: water.value.surfacePresent ? 1 : air.value.soilWetness,
      });
      if (!cover.ok) return cover;
      const site = byName(seed, 'land', groundPart(tile));
      skins.push({ centre: dir, east, north, reachM: reachM / 0.8, gradient: rise, hollow,
        rock: body(cover.value.rock, site, weather.p), state: cover.value.state, depthM: water.value.surfacePresent ? water.value.depthM : 0 });
    }
    return succeeded(skins);
  };
}
