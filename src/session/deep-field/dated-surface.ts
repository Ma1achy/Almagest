import { putBounded } from '../../core/memory/cache';
import { failed, succeeded } from '../../core/result';
import type { Sphere } from '../../engine/simulate/worlds/scene';
import { insideInputFromBody, solveInside } from '../../makers/cosmos/interiors/face';
import { pastRefusal, spaceOf } from '../../makers/cosmos/interiors/past/face';
import { pastThrough } from '../../makers/cosmos/interiors/past/history';
import type { Space, SpaceThen } from '../../makers/cosmos/interiors/past/record';
import { spaceBetween, YOUNG_GYR } from '../../makers/cosmos/interiors/past/space';
import { surfacePast, type SurfacePast } from '../../makers/cosmos/interiors/past/surface';
import type { InsideProfile } from '../../makers/cosmos/interiors/records';
import { solveBodyEnvironment } from '../../makers/cosmos/magnetism/face';
import { isSmallBody } from '../../makers/cosmos/small-bodies/population';
import { livingPlanet, type PlanetFromBody } from '../../makers/land/planet-sites/living/of-body';
import type { SurfaceRecipe, WorldLand } from '../../makers/land/planet-sites/living/gives';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import { lifeOfSystem } from '../../universe/ages/system';
import { datedFrom, systemWithAge, todayOf } from '../../universe/systems/dated';
import { bodyOf, type Body, type StarSystem } from '../../universe/systems/record';
import { YEAR_STEPS, type Moment } from '../../universe/time/clock';
import { elapsedGyr, momentFromDeltaGyr } from '../../universe/time/now';
import { landAtDate } from '../star-systems/terrain';
import { surfaceToday } from '../star-systems/surface';
import { bodyAsked } from './body';
import { insideRefusal } from './refusal';
import { crustSurface } from './surface';

interface DatedSurface extends WorldLand { readonly inside: InsideProfile }

// source: ESTIMATE, plates of the Earth move 0.1 m a year at most (DeMets et al. 2010), so land stands within 100 m for this long
const LAND_LASTS: Moment = 1000n * YEAR_STEPS;
export const landDate = (moment: Moment): Moment => moment - moment % LAND_LASTS;

const isUnchanged = (today: StarSystem, made: StarSystem) => today === made || today.bodies.length === made.bodies.length
  && today.bodies.every(({ id, mass, radius }, k) => { const b = made.bodies[k]!; return b.id === id && b.mass === mass && b.radius === radius; });

function carriedOn(today: StarSystem, then: StarSystem): StarSystem {
  const carries = new Map(today.bodies.flatMap(body => body.carries ? [[body.id, body.carries] as const] : []));
  return carries.size ? datedFrom(then, { ...then, bodies: then.bodies.map(body => ({ ...body, carries: carries.get(body.id) ?? body.carries })) }) : then;
}

function atDate(today: StarSystem, moment: Moment): StarSystem {
  const ageGyr = today.spec.age + elapsedGyr(moment), life = lifeOfSystem(today.spec), then = isUnchanged(today, life.today) ? life.at(moment) : undefined;
  return systemWithAge(then?.ok ? carriedOn(today, then.value.system) : today, ageGyr);
}

function spaceNow(today: StarSystem, body: Body, moment: Moment): Space | null {
  const environment = solveBodyEnvironment(atDate(today, moment), body.id, moment);
  return environment.ok ? spaceOf(environment.value) : null;
}

function spaceThen(today: StarSystem, body: Body): SpaceThen {
  const now = spaceNow(today, body, 0n), { age } = today.spec;
  const young = now && age > 2 * YOUNG_GYR ? spaceNow(today, body, momentFromDeltaGyr(YOUNG_GYR - age)) : null;
  return now && young ? spaceBetween(young, now, age) : () => now;
}

interface Kept { readonly today: StarSystem; past?: ReturnType<typeof pastThrough>; readonly dated: Map<Moment, Answer<DatedSurface>> }
const kept = new WeakMap<Body, Kept>();
const DATES_KEPT = 2;

function keptFor(today: StarSystem, body: Body): Kept {
  const had = kept.get(body);
  if (had && had.today.spec.age === today.spec.age && had.today.spec.seed === today.spec.seed) return had;
  const fresh: Kept = { today, dated: new Map() };
  kept.set(body, fresh);
  return fresh;
}

function make(held: Kept, body: Body, moment: Moment): Answer<DatedSurface> {
  const { today } = held, system = atDate(today, moment), then = bodyOf(system, body.id) ?? body, address = body.id;
  const inside = solveInside(insideInputFromBody(system, then));
  if (!inside.ok) return failed(insideRefusal(inside.error));
  const withRecipe = (past?: SurfacePast): Answer<DatedSurface> => {
    const recipe = crustSurface(system, then, inside.value, past);
    return succeeded({ inside: inside.value, meanRadiusM: inside.value.shape.meanRadiusM, past, recipe: recipe && { ...recipe, land: landAtDate(recipe.land, moment) } });
  };
  if (isSmallBody(body)) return withRecipe();
  const { bodyClass } = inside.value;
  if (bodyClass !== 'rocky' && bodyClass !== 'icy') return failed({ kind: 'nothing-there', address, what: 'solid crust' });
  const history = held.past ??= pastThrough({ system: today, body }, spaceThen(today, body));
  if (!history.ok) return history.error.kind === 'no-orbit' ? withRecipe() : failed(pastRefusal(history.error, address));
  const past = surfacePast(history.value, moment);
  return past.ok ? withRecipe(past.value) : failed(pastRefusal(past.error, address));
}

export function datedSurface(system: StarSystem, bodyThen: Body, moment: Moment): Answer<DatedSurface> {
  const source = todayOf(system), found = bodyOf(source, bodyThen.id), today = found ? source : system, body = found ?? bodyThen;
  const date = landDate(moment), held = keptFor(today, body), had = held.dated.get(date);
  if (had) return had;
  return putBounded(held.dated, date, make(held, body, date), DATES_KEPT);
}

type Surface = Pick<Sphere, 'land' | 'planet' | 'air' | 'radiusM'>;

export function surfaceWith(system: StarSystem, body: Body, recipe?: SurfaceRecipe): Surface {
  const plain = surfaceToday(system, body);
  const { land, planet, ...rest } = plain;
  if (!land) return plain;
  return recipe ? { ...rest, land: recipe.land, ...planet && !recipe.land.made && { planet: recipe.planet ?? planet } } : rest;
}

export function surfaceOf(today: StarSystem, body: Body, moment: Moment): Surface {
  const dated = body.kind === 'star' || body.make === 'giant' || body.make === 'neptune' ? undefined : datedSurface(today, body, moment);
  return surfaceWith(today, body, dated?.ok ? dated.value.recipe : undefined);
}

export async function worldLandAt(take: Take, asked: PlaceAsked): Promise<Answer<WorldLand>> {
  const at = await bodyAsked(take, { ...asked, moment: landDate(asked.moment) });
  if (!at.ok) return at;
  const { today, body } = at.value, dated = datedSurface(today, body, asked.moment);
  if (!dated.ok) return dated.error.kind === 'nothing-there' ? failed({ ...dated.error, address: asked.address }) : dated;
  const { recipe, past, meanRadiusM } = dated.value;
  return succeeded({ recipe, past, meanRadiusM });
}

export function planetOf(today: StarSystem, body: Body, moment: Moment): PlanetFromBody | undefined {
  const dated = datedSurface(today, body, moment);
  if (!dated.ok) return dated.error.kind === 'nothing-there' ? livingPlanet(today, body) : undefined;
  return dated.value.recipe?.planet ?? livingPlanet(today, body, dated.value.inside, dated.value.past?.now);
}
