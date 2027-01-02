import { BoundedMap } from '../../../../../core/memory/cache';
import { toBall } from '../../../../../makers/cosmos/strange/radius';
import { nextTurn } from '../../../../../core/workers/turn';
import { clamp, len, unit } from '../../../../../core/math/vec';
import { gasScaleM, heightAtM } from '../../../../../core/physics/matter/gas-scale';
import { byName } from '../../../../../core/random/chain';
import { failed, succeeded } from '../../../../../core/result';
import { dropSizes, rainSizes } from '../../../../../engine/render/light/sky/solve';
import { skyLighting, type Lighting } from '../../../../../engine/render/light/sky/lamps';
import { airMaterial, airTopM, skyProfileSteps, type Boundary } from '../../../../../engine/render/volume/air/profile';
import { vacuumView } from '../../../../../engine/render/volume/air/vacuum';
import { atPlace } from '../../../../../engine/run/fields/addressed';
import { atOnce } from '../../../../../makers/cosmos/galaxy/slices';
import type { Weather } from '../../../../../makers/land/weather/gives';
import type { LightOf } from '../../../../../makers/shared/light/gives';
import type { Air } from '../../../../../makers/land/planet-sites/air';
import { airColumn } from '../../../../../makers/land/planet-sites/living/column';
import { fromBody, type Planet } from '../../../../../makers/land/planet-sites/living/record';
import type { Answer, Faces, PlaceAsked, Spot, Take } from '../../../../../universe/address/faces';
import { placeKey, placeParts } from '../../../../../universe/address/place-key';
import type { AirColumn, AirField, AirKept, AirOptics, AirView, PlanetNow } from '../../../../../universe/systems/air/gives';
import { skyOf } from '../../../../../universe/systems/air/climate/sky';
import { seasonStateAt } from '../../../../../makers/land/climate/sample';
import { ozoneShareAt } from '../../../../../makers/land/planet-sites/living/gas';
import { airCellSteps, clearCells, type AirCells } from './cells';
import { pressuresAround, steppedBoundary, steppedK } from './steps';
import { transportSteps, transportProgram } from './transport';

export interface AirMakings {
  readonly recipe: Planet;
  readonly seed: number;
  readonly lighting: (point: Spot) => ReturnType<typeof skyLighting>;
  readonly cells: (point: Spot, radiusM: number) => Generator<void, Answer<AirCells>>;
  readonly state: (point: Spot) => Answer<{ readonly air: Air; readonly radiusM: number; readonly dust: NonNullable<Boundary['dust']>; readonly reasons: readonly string[]; readonly inland?: number; readonly ozone?: number; readonly dry?: number;
    // source: OURS, how high the ground of the place lies over the level where this air begins, and the pressure at that ground
    readonly ground?: { readonly overM: number; readonly pressurePa: number } }>;
}

// source: OURS, the weather tells the pressure at the ground of the place, and the march reads its air from the mean radius up: it begins there with the pressure of that level, and where the ground lies lower, at the ground
// source: OURS, a few turns find the pressure and the warmth of the level where the air begins, from which the same fall of warmth that the march has leads up to those of the ground
const LEVEL_TURNS = 8;
function levelUnder(world: Planet, material: Air, groundPa: number, temperatureK: number, overM: number): Air {
  let air: Air = { ...material, pressurePa: groundPa, temperatureK };
  if (overM > 0) for (let turn = 0; turn < LEVEL_TURNS; turn++) {
    const { pressure: thin, warmth: cold } = airColumn(world, air).at(overM);
    air = { ...air, pressurePa: groundPa / thin, temperatureK: temperatureK / cold };
  }
  return air;
}

export const airUnder = (weather: Weather, material: Air, world: Planet, season?: Parameters<typeof ozoneShareAt>[1]): AirMakings['state'] => point => {
  const { gravity, giant, gases, water } = world;
  const sample = weather.at({ ...point, heightM: 0 }, 'sustained');
  if (!sample.ok) return sample;
  const { surfacePressurePa: groundPa, pressureAnomalyPa: stormPa, surfaceTemperatureK: temperatureK, inlandShare: inland, dryShare: dry, radiusM: meanM, sky, wind, reasons } = sample.value;
  const scaleM = gasScaleM({ ...material, temperatureK }, gravity), calmPa = groundPa - stormPa, groundM = giant || !(calmPa > 0) ? 0 : heightAtM(material.pressurePa, calmPa, scaleM);
  const overM = Math.max(0, groundM), air = levelUnder(world, material, groundPa, temperatureK, overM), radiusM = meanM + Math.min(0, groundM);
  return succeeded({ air, radiusM, reasons, inland, ground: { overM, pressurePa: groundPa },
    // source: OURS, only ground that rain holds down elsewhere on the same world is a desert; where it rains nowhere the dust is the world's own
    ...water > 0 && dry !== undefined && { dry },
    ...gases.o2 && { ozone: ozoneShareAt(point.direction[2], season) },
    dust: { opticalDepth: sky.dust.opticalDepth, mixedDepthM: wind.mixedDepthM } });
};

interface Inside { readonly filled: AirCells; readonly lit: Lighting; readonly boundary: Boundary }
const KEPT_INSIDES = 4;

function pointOf(spot: Spot): Answer<Spot & { readonly heightM: number }> {
  const length = len(spot.direction), heightM = spot.heightM ?? 0;
  if (!(length > 0 && heightM >= 0 && spot.cellM > 0 && Number.isFinite(length + heightM + spot.cellM)))
    return failed({ kind: 'outside-law', law: 'air', says: 'Give a direction, a positive cell width and a nonnegative height in metres.' });
  return succeeded({ direction: unit(spot.direction, length), cellM: spot.cellM, heightM });
}

export async function airOver({ recipe, seed, lighting, cells, state }: AirMakings): Promise<Answer<AirField>> {
  const program = await transportProgram();
  if (!program.ok) return program;
  // source: OURS, the first air of a place, its optics and its dress are made one after another in one hand from the same cells of cloud; seed 1 A2 in Node, .17 and .11 s saved in the second and third
  const insides = new BoundedMap<string, Inside>(KEPT_INSIDES);
  return succeeded({ at(spot): Answer<AirColumn> {
    const asked = pointOf(spot);
    if (!asked.ok) return asked;
    const point = asked.value, { heightM } = point;
    const here = state(point);
    if (!here.ok) return here;
    const { air, radiusM, dust, reasons, inland, ozone, dry, ground = { overM: 0, pressurePa: air.pressurePa } } = here.value, { pressurePa, temperatureK } = air;
    const world = { ...recipe, pressure: pressurePa, warmth: temperatureK };
    const scaleM = gasScaleM(air, world.gravity);
    const topM = airTopM(scaleM, radiusM);
    const filling = function* (): Generator<void, Answer<Inside>> {
      const key = [...point.direction, point.cellM, heightM].join(' '), known = insides.get(key);
      if (known) return succeeded(known);
      const lit = lighting(point);
      if (!lit.ok) return lit;
      yield;
      const filled = yield* cells(point, radiusM);
      if (!filled.ok) return filled;
      const { lamps, albedo, oxygenCdM2 } = lit.value;
      const made = { filled: filled.value, lit: lit.value, boundary: { ...lamps[0]!, radiusM, albedo, oxygenCdM2, dust, inland, ...ozone !== undefined && { ozone }, ...dry !== undefined && { dry } } };
      insides.set(key, made);
      return succeeded(made);
    };
    const optics = function* (): Generator<void, Answer<AirOptics>> {
      const inside = yield* filling();
      if (!inside.ok) return inside;
      const { filled, boundary } = inside.value, stepped = steppedBoundary(boundary), { radiusRad } = stepped, warmth = steppedK(temperatureK);
      const solves: AirOptics['solves'][number][] = [];
      for (const { pressurePa: pressure, share } of pressuresAround(pressurePa))
        solves.push({ share, ask: { radiusRad, profile: yield* skyProfileSteps({ ...world, pressure, warmth }, { ...air, pressurePa: pressure, temperatureK: warmth }, stepped) } });
      return succeeded({
        solves,
        drop: { sizes: dropSizes(filled), radiusRad }, ...filled.rain && { rain: { sizes: rainSizes(filled), radiusRad } },
      });
    };
    const opening = function* (kept?: AirKept, first?: boolean): Generator<void, Answer<AirView>> {
      const inside = yield* filling();
      if (!inside.ok) return inside;
      const { filled, lit: { lamps, nightWm2SrUm }, boundary } = inside.value, profile = yield* skyProfileSteps(world, air, boundary);
      const view = yield* transportSteps(program.value, profile, lamps, filled, heightM, seed, nightWm2SrUm, kept, first, ground.overM);
      return view.ok ? succeeded({ ...view.value, volume: { ...view.value.volume, radiusM, topM } }) : view;
    };
    return succeeded({ pressurePa: ground.pressurePa, temperatureK, radiusM, scaleM, topM, hazeOpticalDepth: air.dust.depth,
      dustOpticalDepth: dust.opticalDepth, why: [...reasons, 'Gas scale height ' + scaleM + ' m at ' + ground.pressurePa + ' Pa.'],
      optics, opening, open: () => atOnce(opening()),
    });
  } });
}

const bareField = (light: LightOf, radiusM: number, meanK: number): Answer<AirField> =>
  succeeded({ at(spot): Answer<AirColumn> {
    const asked = pointOf(spot);
    if (!asked.ok) return asked;
    const point = asked.value, { heightM } = point;
    const opening = function* (): Generator<void, Answer<AirView>> {
      const lightHere = skyLighting(light, point, false);
      if (!lightHere.ok) return lightHere;
      const { lamps, albedo, nightWm2SrUm } = lightHere.value;
      return succeeded(vacuumView(lamps, albedo, radiusM, heightM, nightWm2SrUm));
    };
    return succeeded({
      pressurePa: 0, temperatureK: meanK, radiusM, scaleM: 0, topM: 0, hazeOpticalDepth: 0, dustOpticalDepth: 0,
      why: ['No atmosphere (0 Pa): starlight and ground light pass unattenuated.'],
      opening, open: () => atOnce(opening()),
    });
  } });

type WorldOfAir = PlanetNow & { readonly place: PlaceAsked; readonly light: LightOf; readonly giant: boolean; readonly airless: boolean };
async function worldAsked(take: Take, asked: PlaceAsked): Promise<Answer<WorldOfAir>> {
  const parts = placeParts(asked.address);
  if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for air' });
  const { galaxy, star, body: bodyId } = parts.value, place = { address: placeKey({ galaxy, star, body: bodyId }), moment: asked.moment };
  const planet = await atPlace(take, 'planet', place);
  if (!planet.ok) return planet;
  const { body, airPa } = planet.value, giant = body.make === 'giant' || body.make === 'neptune';
  await nextTurn();
  const light = await atPlace(take, 'light', place);
  return light.ok ? succeeded({ ...planet.value, place, light: light.value, giant, airless: !giant && !(airPa > 0) }) : light;
}

const noOptics = (): Answer<never> => failed({ kind: 'part-not-in-yet', what: 'gas optics at this pressure and gravity' });

const ofWorld = (take: Take, airOf: (world: WorldOfAir, asked: PlaceAsked) => Promise<Answer<AirField>>): Faces['air'] => ({ async of(asked) {
  const world = await worldAsked(take, asked);
  if (!world.ok) return world;
  const { body, meanK, light, airless } = world.value;
  if (airless) return bareField(light, body.radius, meanK);
  await nextTurn();
  return airOf(world.value, asked);
} });

export function airFrom(take: Take, seed: number): Faces['air'] {
  return ofWorld(take, async ({ system, body, place, light, giant }, asked) => {
    const weather = await atPlace(take, 'weather', place);
    if (!weather.ok) return weather;
    await nextTurn();
    const clouds = await atPlace(take, 'clouds', place);
    if (!clouds.ok) return clouds;
    await nextTurn();
    const ground = giant ? undefined : await atPlace(take, 'ground', place);
    if (ground && !ground.ok && ground.error.kind !== 'nothing-there') return ground;
    await nextTurn();
    const waters = giant ? undefined : await atPlace(take, 'waters', place);
    if (waters && !waters.ok && waters.error.kind !== 'nothing-there') return waters;
    await nextTurn();
    const bodySeed = byName(seed, 'body', place.address);
    const recipe = (ground?.ok ? ground.value.land?.planet : undefined) ?? fromBody(body, bodySeed, system.spec.age);
    const material = airMaterial(recipe);
    if (!material) return noOptics();
    const turns = skyOf(system, body), season = turns && { longitudeRad: seasonStateAt(turns, asked.moment).longitudeRad, tiltRad: turns.locked ? 0 : turns.tiltRad };
    return airOver({
      recipe, seed: bodySeed,
      lighting: point => skyLighting(light, point, (recipe.gases.o2 ?? 0) > 0, ground?.ok ? toBall(ground.value) : undefined),
      cells: (point, radiusM) => airCellSteps(clouds.value, weather.value, waters?.ok ? waters.value : undefined, point, radiusM, giant),
      state: airUnder(weather.value, material, recipe, season),
    });
  });
}

// source: OURS, a disc so small that no place on it is told from another has the one air of its whole world: the pressure and warmth the world is written with, its land and its sea by their shares, ozone in its mean, and no cloud, for the clouds are laid by themselves
export function meanState(recipe: Planet, air: Air, radiusM: number): ReturnType<AirMakings['state']> {
  return succeeded({ air, radiusM, dust: { opticalDepth: 0, mixedDepthM: 0 }, inland: 1 - clamp(recipe.water, 0, 1), reasons: ['The mean air of the whole world.'] });
}

export function meanAirFrom(take: Take, seed: number): Faces['mean-air'] {
  return ofWorld(take, async ({ system, body, place, light, giant }) => {
    const land = giant ? undefined : await atPlace(take, 'world-land', place);
    if (land && !land.ok && land.error.kind !== 'nothing-there') return land;
    const surface = land?.ok ? land.value.recipe : undefined, bodySeed = byName(seed, 'body', place.address);
    const recipe = surface?.land.planet ?? fromBody(body, bodySeed, system.spec.age), material = airMaterial(recipe);
    if (!material) return noOptics();
    const radiusM = surface?.radiusM ?? body.radius, cellM = airTopM(gasScaleM(material, recipe.gravity), radiusM);
    return airOver({
      recipe, seed: bodySeed,
      lighting: point => skyLighting(light, point, (recipe.gases.o2 ?? 0) > 0, surface && toBall(surface)),
      cells: () => clearCells(cellM),
      state: () => meanState(recipe, material, radiusM),
    });
  });
}
