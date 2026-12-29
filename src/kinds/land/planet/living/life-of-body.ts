import { failed, succeeded, type Result } from '../../../../core/result';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Common } from '../../../../universe/common';
import { landNameOf } from '../../../../makers/life/alien/vegetation/claim';
import { conditionsDoor, worldLife, type LifeChange, type LifeWorld, type WaterHere, type WorldLife } from '../../../../makers/life/biospheres';
import { buildWorldProfile, placeMatter } from '../../../../makers/land/minerals';
import { illuminationAt } from '../../../../makers/land/waters/light/daylight';
import { openWaters } from '../../../../makers/land/waters/face';
import { MONTHS, sampleClimateMonth } from '../../../../makers/land/climate';
import type { Answer } from '../../../../universe/address/faces';
import { readLifeWater } from './life-water';
import { steps, type Moment } from '../../../../universe/time/clock';
import { worldSeed, type Body, type StarSystem } from '../../../../universe/systems/record';
import { broadGroundM } from './ground/broad';
import { finerClimate, readAt, type Globe } from '../../../../makers/land/planet-sites/living/globe';
import { groundCauses } from './ground/changes';
import { livingPlanet } from '../../../../makers/land/planet-sites/living/of-body';
import { wet, type Planet } from '../../../../makers/land/planet-sites/living/record';
import { globeOf } from '../../../../makers/land/planet-sites/living/ground/relief';
import { watersWorldOf } from './sea/waters-of';

type NoLife = { readonly kind: 'no-ground' | 'no-air'; readonly body: string };

export function lifeWorldOf(planet: Planet, radiusM: number, address: string, imagined: number, changes: readonly LifeChange[] = []): LifeWorld {
  const starTempK = planet.past?.star ?? 5772;
  const imaginedLand = imagined > 0 ? landNameOf(planet.imagined, planet, starTempK) : null;
  return {
    worldSeed: planet.past?.world ?? planet.seed, address, radiusM, gravityMS2: planet.gravity, pressurePa: planet.pressure, meanWarmthK: planet.warmth, liquidSea: wet(planet),
    starTempK, dayS: planet.day, yearS: planet.sky?.yearS ?? 365.25 * 86400, tidallyLocked: !!planet.still,
    ageGyr: planet.age, oxygenShare: planet.gases.o2 ?? 0, imagined, ...imaginedLand && { imaginedLand }, changes,
  };
}

export type SoilFood = (dir: readonly [number, number, number], warmthC: number, rainMYr: number, runoffMYr: number) => number;

const HOURS = 8;

function watersOf(planet: Planet, globe: Globe, radiusM: number, system?: StarSystem, bodyId?: string): (dir: readonly [number, number, number], date: Moment, cellM: number) => Answer<WaterHere | undefined> {
  const opened = openWaters(watersWorldOf({ planet, globe, radiusM, system, bodyId }));
  if (!opened.ok) return (): Answer<WaterHere | undefined> => failed({ kind: 'outside-law', law: 'waters for life', says: opened.error.kind });
  const sea = opened.value, day = steps(Math.abs(planet.day));
  return ([x, y, z], date, cellM) => {
    const dir: Vector3 = [x, y, z], from = date - (date % day + day) % day, hours = Array.from({ length: HOURS }, (_, k) => from + day * BigInt(k) / BigInt(HOURS));
    const height = (at: Moment) => illuminationAt(sea.world, dir, at).starCosineZenith, noon = hours.reduce((best, at) => height(at) > height(best) ? at : best);
    return readLifeWater(depthM => {
      const read = sea.at({ dir, footprintM: cellM, subSurfaceDepthM: depthM }, noon);
      return read.ok ? read : failed({ kind: 'outside-law', law: 'waters for life', says: read.error.kind });
    });
  };
}

export function lifeOnGlobe(planet: Planet, globe: Globe, world: LifeWorld, soilFood?: SoilFood, system?: StarSystem, bodyId?: string): WorldLife {
  return worldLife(world, conditionsDoor({
    waterAt: watersOf(planet, globe, world.radiusM, system, bodyId),
    world,
    heightAt: dir => succeeded(broadGroundM(planet, globe, [...dir])),
    yearAt: (dir, elevationM) => {
      const finer = finerClimate(globe, [...dir]);
      return succeeded(Array.from({ length: MONTHS }, (_, month) => sampleClimateMonth(globe.seasonal, dir, elevationM, month, finer)));
    },
    ...globe.crust && { heatAt: (dir: readonly [number, number, number]) => succeeded(readAt(globe.crust!.heat, globe.crust!.n, [...dir])) },
    ...soilFood && { soilFood: (dir, _elevationM, _cellM, warmthC, rainMYr, runoffMYr) => succeeded(soilFood(dir, warmthC, rainMYr, runoffMYr)) },
  }));
}

function soilOf(system: StarSystem, body: Body, planet: Planet, globe: Globe): SoilFood | undefined {
  const profile = buildWorldProfile({ system, body, moment: 0n, groundAt: dir => groundCauses(planet, globe, dir) });
  if (!profile.ok) return undefined;
  return (dir, warmthC, rainMYr, runoffMYr) => {
    const found = placeMatter(profile.value, { dir, temperatureK: warmthC + 273.15, rainMYr, runoffMYr, elevationM: broadGroundM(planet, globe, [...dir]), ground: groundCauses(planet, globe, dir) });
    return found.ok ? found.value.soil.fertility : 0;
  };
}

export function lifeOfBody(system: StarSystem, body: Body, how: Common, changes: readonly LifeChange[] = []): Result<WorldLife, NoLife> {
  const planet = livingPlanet(system, body);
  if (planet.giant) return failed({ kind: 'no-ground', body: body.id });
  if (planet.pressure <= 0) return failed({ kind: 'no-air', body: body.id });
  const globe = globeOf(planet, body.radius), world = lifeWorldOf(planet, body.radius, `${system.spec.seed}/${body.id}`, body.carries?.imagined === undefined ? 0 : how.imagined, changes);
  return succeeded(lifeOnGlobe(planet, globe, { ...world, worldSeed: worldSeed(system, body) }, soilOf(system, body, planet, globe), system, body.id));
}
