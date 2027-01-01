import { eastNorth } from '../../../../core/physics/frames/stand';
import { meanFour } from '../../../../makers/land/terrain/landforms/tile';
import { BoundedMap } from '../../../../core/memory/cache';
import { texelM } from '../../../../core/math/geometry/cube';
import { dot, len, type Vector3 } from '../../../../core/math/vec';
import { byName } from '../../../../core/random/chain';
import { succeeded } from '../../../../core/result';
import type { Climate } from '../../../../makers/land/climate/gives';
import type { Minerals } from '../../../../makers/land/minerals/gives';
import type { Waters } from '../../../../makers/land/waters/gives';
import { coverOf } from '../../../../makers/land/planet-sites/land/ground/cover';
import type { World } from '../../../../makers/land/planet-sites/land/ground/relief';
import type { IncisedSheet } from '../../../../makers/land/planet-sites/living/ground/relief';
import { DISTRICT_M, deposits, resolvesDistrict, type District } from '../../../../makers/land/terrain/landforms/erosion/deposits';
import type { ReliefSite } from '../../../../makers/land/terrain/landforms/erosion/profiles';
import type { World as Weather } from '../../../../makers/land/terrain/history/world';
import type { Answer } from '../../../../universe/address/faces';
import { groundPart } from '../../../../universe/address/place-key';
import { groundFootprint } from './ground/footprint';
import { elevation } from './ground/weathering';

type Cell = ReturnType<typeof groundFootprint>[number];

export function districts(terrain: World, weather: Weather, minerals: Minerals, climate: Answer<Climate>, waters: Answer<Waters>) {
  const { radiusM, seed } = terrain;
  const sites = new BoundedMap<string, ReliefSite>(1024);
  const observations = new BoundedMap<string, District>(1024);
  function sample(cell: Cell): Answer<District> {
    const key = groundPart(cell.tile);
    const known = observations.get(key);
    if (known) return succeeded(known);
    const result = observe(cell);
    if (result.ok) observations.set(key, result.value);
    return result;
  }
  function observe({ tile, dir, reachM }: Cell): Answer<District> {
    if (!climate.ok) return climate;
    if (!waters.ok) return waters;
    const { page, rise, level } = elevation(terrain, dir, reachM);
    const h = page.reliefM ?? page.h;
    const heightM = h[4]!;
    const spot = { direction: dir, heightM, cellM: reachM };
    const rock = minerals.at(spot);
    if (!rock.ok) return rock;
    const air = climate.value.at(spot);
    if (!air.ok) return air;
    const water = waters.value.at({ ...spot, mean: true });
    if (!water.ok) return water;
    const { annualRainMYr, seaLevelKelvin, warmestMonthKelvin, coldestMonthKelvin, windMS, windSpeedMS } = air.value;
    const local = { ...weather, gust: windSpeedMS > 0 && !water.value.surfacePresent ? weather.gust : 0,
      rain: annualRainMYr, T: seaLevelKelvin, yT: (warmestMonthKelvin - coldestMonthKelvin) / 2,
      age: Math.min(weather.age, rock.value.formation.crustAgeGyr * 1e9) };
    const [east, north] = eastNorth(dir);
    const hollow = (meanFour(h[1]!, h[3]!, h[5]!, h[7]!) - heightM) / texelM(radiusM, level);
    const cover = coverOf(local, rock.value, heightM, len(rise), {
      gx: dot(rise, east), gy: dot(rise, north), hollow, rise: -hollow,
      wx: windSpeedMS > 0 ? dot(windMS, east) / windSpeedMS : 0,
      wy: windSpeedMS > 0 ? dot(windMS, north) / windSpeedMS : 0,
      sand: (rock.value.minerals.quartz ?? 0) * rock.value.matter.coatShare,
      sink: water.value.surfacePresent ? 1 : air.value.soilWetness,
    });
    if (!cover.ok) return cover;
    return succeeded({ seed: byName(seed, 'land', groundPart(tile)), centre: dir, gradient: rise, heightM, hollow,
      incisionM: terrain.living ? (page as IncisedSheet).incisionM[4]! : 0, ageYr: local.age,
      exposure: cover.value, air: air.value, material: rock.value, water: water.value });
  }
  function* reliefSteps(d: Vector3, widthM: number, cellM: number): Generator<void, Answer<ReliefSite[]>> {
    const result: ReliefSite[] = [];
    if (!resolvesDistrict(cellM)) return succeeded(result);
    for (const cell of groundFootprint(radiusM, d, widthM + DISTRICT_M, DISTRICT_M)) {
      const key = groundPart(cell.tile);
      let site = sites.get(key);
      if (!site) {
        yield;
        const here = sample(cell);
        if (!here.ok) return here;
        sites.set(key, site = deposits(here.value));
      }
      if (site.parts.length) result.push(site);
    }
    return succeeded(result);
  }
  return { sample, reliefSteps };
}
