import { broken, failed, succeeded, type Result } from '../../../../core/result';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Common } from '../../../../universe/common';
import { conditionsDoor, UPPER_M, worldLife, type LifeChange, type LifeWorld, type WaterHere, type WorldLife } from '../../../../makers/life/biospheres';
import { buildWorldProfile, placeMatter } from '../../../../makers/land/terrain-processes/minerals';
import { illuminationAt } from '../../../../makers/land/waters/light/daylight';
import { openWaters } from '../../../../makers/land/waters/face';
import { freezingWarmthK } from '../../../../makers/land/waters/liquids';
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
  return {
    worldSeed: planet.past?.world ?? planet.seed, address, radiusM, gravityMS2: planet.gravity, pressurePa: planet.pressure, meanWarmthK: planet.warmth, liquidSea: wet(planet),
    starTempK: planet.past?.star ?? 5772, dayS: planet.day, yearS: planet.sky?.yearS ?? 365.25 * 86400, tidallyLocked: !!planet.still,
    ageGyr: planet.age, oxygenShare: planet.gases.o2 ?? 0, imagined, changes,
  };
}

export type SoilFood = (dir: readonly [number, number, number], warmthC: number, rainMYr: number, runoffMYr: number) => number;

const HOURS = 8, DEEP_M = 40;

function watersOf(planet: Planet, globe: Globe, radiusM: number, system?: StarSystem, bodyId?: string): (dir: readonly [number, number, number], date: Moment) => WaterHere | undefined {
  const opened = openWaters(watersWorldOf({ planet, globe, radiusM, system, bodyId }));
  if (!opened.ok) return () => undefined;
  const sea = opened.value, day = steps(Math.abs(planet.day));
  return ([x, y, z], date) => {
    const dir: Vector3 = [x, y, z], from = date - (date % day + day) % day, hours = Array.from({ length: HOURS }, (_, k) => from + day * BigInt(k) / BigInt(HOURS));
    const height = (at: Moment) => illuminationAt(sea.world, dir, at).starCosineZenith, noon = hours.reduce((best, at) => height(at) > height(best) ? at : best);
    const upper = sea.at({ dir, subSurfaceDepthM: UPPER_M }, noon);
    if (!upper.ok) return broken(`life asks the waters a proper place, ${upper.error.kind}`);
    const { value: here } = upper, { liquidRecord } = here;
    if (!here.surfacePresent || !liquidRecord || here.liquid !== 'water' && here.liquid !== 'brine' || here.bodyKind === 'ground-water') return undefined;
    const below = sea.at({ dir, subSurfaceDepthM: DEEP_M }, noon), lost = (share: number) => -Math.log(Math.max(share, 1e-30)), top = lost(here.column.optics.surfaceShare);
    return {
      salty: here.bodyKind === 'sea', depthM: here.depthM, warmthC: here.warmthK - 273.15, freezesC: freezingWarmthK(liquidRecord, here.saltGKg) - 273.15, saltPpt: here.saltGKg,
      dimsPerM: [top / UPPER_M, below.ok ? Math.max(0, lost(below.value.column.optics.surfaceShare) - top) / (DEEP_M - UPPER_M) : top / UPPER_M],
    };
  };
}

export function lifeOnGlobe(planet: Planet, globe: Globe, world: LifeWorld, soilFood?: SoilFood, system?: StarSystem, bodyId?: string): WorldLife {
  return worldLife(world, conditionsDoor({
    waterAt: watersOf(planet, globe, world.radiusM, system, bodyId),
    world, climate: globe.seasonal, heightM: dir => broadGroundM(planet, globe, [...dir]), finer: dir => finerClimate(globe, [...dir]),
    ...globe.crust && { heatWm2: (dir: readonly [number, number, number]) => readAt(globe.crust!.heat, globe.crust!.n, [...dir]) }, ...soilFood && { soilFood },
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
