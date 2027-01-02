import { BoundedMap } from '../../../../../core/memory/cache';
import { toBall } from '../../../../../makers/cosmos/strange/radius';
import { nextTurn } from '../../../../../core/workers/turn';
import { len, unit } from '../../../../../core/math/vec';
import { gasScaleM, heightAtM, pressureAtPa } from '../../../../../core/physics/matter/gas-scale';
import { byName } from '../../../../../core/random/chain';
import { failed, succeeded } from '../../../../../core/result';
import { dropSizes, rainSizes } from '../../../../../engine/render/light/sky/solve';
import { skyLighting, type Lighting } from '../../../../../engine/render/light/sky/lamps';
import { airMaterial, airTopM, skyProfileSteps, type Boundary } from '../../../../../engine/render/volume/air/profile';
import { vacuumView } from '../../../../../engine/render/volume/air/vacuum';
import { atPlace } from '../../../../../engine/run/fields/addressed';
import { atOnce } from '../../../../../makers/cosmos/galaxy/slices';
import type { Weather } from '../../../../../makers/land/weather/gives';
import type { Air } from '../../../../../makers/land/planet-sites/air';
import { fromBody, type Planet } from '../../../../../makers/land/planet-sites/living/record';
import type { Answer, Faces, Spot, Take } from '../../../../../universe/address/faces';
import { placeKey, placeParts } from '../../../../../universe/address/place-key';
import type { AirColumn, AirField, AirKept, AirOptics, AirView } from '../../../../../universe/systems/air/gives';
import { airCellSteps, type AirCells } from './cells';
import { pressuresAround, steppedBoundary, steppedK } from './steps';
import { transportSteps, transportProgram } from './transport';

export interface AirMakings {
  readonly recipe: Planet;
  readonly seed: number;
  readonly lighting: (point: Spot) => ReturnType<typeof skyLighting>;
  readonly cells: (point: Spot, radiusM: number) => Generator<void, Answer<AirCells>>;
  readonly state: (point: Spot) => Answer<{ readonly air: Air; readonly radiusM: number; readonly dust: NonNullable<Boundary['dust']>; readonly reasons: readonly string[]; readonly inland?: number;
    // source: OURS, how high the ground of the place lies over the level where this air begins, and the pressure at that ground
    readonly ground?: { readonly overM: number; readonly pressurePa: number } }>;
}

// source: OURS, the weather tells the pressure at the ground of the place, and the march reads its air from the mean radius up: it begins there with the pressure of that level, and where the ground lies lower, at the ground
export const airUnder = (weather: Weather, material: Air, { gravity, giant }: Pick<Planet, 'gravity' | 'giant'>): AirMakings['state'] => point => {
  const sample = weather.at({ ...point, heightM: 0 }, 'sustained');
  if (!sample.ok) return sample;
  const { surfacePressurePa: groundPa, pressureAnomalyPa: stormPa, surfaceTemperatureK: temperatureK, inlandShare: inland, radiusM: meanM, sky, wind, reasons } = sample.value;
  const scaleM = gasScaleM({ ...material, temperatureK }, gravity), calmPa = groundPa - stormPa, groundM = giant || !(calmPa > 0) ? 0 : heightAtM(material.pressurePa, calmPa, scaleM);
  const overM = Math.max(0, groundM), pressurePa = pressureAtPa(groundPa, -overM, scaleM), radiusM = meanM + Math.min(0, groundM);
  return succeeded({ air: { ...material, pressurePa, temperatureK }, radiusM, reasons, inland, ground: { overM, pressurePa: groundPa },
    dust: { opticalDepth: sky.dust.opticalDepth, mixedDepthM: wind.mixedDepthM } });
};

interface Inside { readonly filled: AirCells; readonly lit: Lighting; readonly boundary: Boundary }
const KEPT_INSIDES = 4;

export async function airOver({ recipe, seed, lighting, cells, state }: AirMakings): Promise<Answer<AirField>> {
  const program = await transportProgram();
  if (!program.ok) return program;
  // source: OURS, the first air of a place, its optics and its dress are made one after another in one hand from the same cells of cloud; seed 1 A2 in Node, .17 and .11 s saved in the second and third
  const insides = new BoundedMap<string, Inside>(KEPT_INSIDES);
  return succeeded({ at(spot): Answer<AirColumn> {
    const length = len(spot.direction), heightM = spot.heightM ?? 0;
    if (!(length > 0 && heightM >= 0 && spot.cellM > 0 && Number.isFinite(length + heightM + spot.cellM)))
      return failed({ kind: 'outside-law', law: 'air', says: 'Give a direction, a positive cell width and a nonnegative height in metres.' });
    const point = { direction: unit(spot.direction, length), cellM: spot.cellM, heightM };
    const here = state(point);
    if (!here.ok) return here;
    const { air, radiusM, dust, reasons, inland, ground = { overM: 0, pressurePa: air.pressurePa } } = here.value, { pressurePa, temperatureK } = air;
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
      const made = { filled: filled.value, lit: lit.value, boundary: { ...lamps[0]!, radiusM, albedo, oxygenCdM2, dust, inland } };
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

export function airFrom(take: Take, seed: number): Faces['air'] {
  return { async of(asked): Promise<Answer<AirField>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for air' });
    const { galaxy, star, body: bodyId } = parts.value;
    const address = placeKey({ galaxy, star, body: bodyId });
    const place = { address, moment: asked.moment };
    const planet = await atPlace(take, 'planet', place);
    if (!planet.ok) return planet;
    const { system, body, airPa, meanK } = planet.value;
    const giant = body.make === 'giant' || body.make === 'neptune';
    await nextTurn();
    const light = await atPlace(take, 'light', place);
    if (!light.ok) return light;
    if (!giant && !(airPa > 0)) {
      return succeeded({ at(spot): Answer<AirColumn> {
        const length = len(spot.direction), heightM = spot.heightM ?? 0;
        if (!(length > 0 && heightM >= 0 && spot.cellM > 0 && Number.isFinite(length + heightM + spot.cellM)))
          return failed({ kind: 'outside-law', law: 'air', says: 'Give a direction, a positive cell width and a nonnegative height in metres.' });
        const point = { direction: unit(spot.direction, length), cellM: spot.cellM, heightM };
        const opening = function* (): Generator<void, Answer<AirView>> {
          const lightHere = skyLighting(light.value, point, false);
          if (!lightHere.ok) return lightHere;
          const { lamps, albedo, nightWm2SrUm } = lightHere.value;
          return succeeded(vacuumView(lamps, albedo, body.radius, heightM, nightWm2SrUm));
        };
        return succeeded({
          pressurePa: 0, temperatureK: meanK, radiusM: body.radius, scaleM: 0, topM: 0, hazeOpticalDepth: 0, dustOpticalDepth: 0,
          why: ['No atmosphere (0 Pa): starlight and ground light pass unattenuated.'],
          opening, open: () => atOnce(opening()),
        });
      } });
    }
    await nextTurn();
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
    const bodySeed = byName(seed, 'body', address);
    const recipe = (ground?.ok ? ground.value.land?.planet : undefined) ?? fromBody(body, bodySeed, system.spec.age);
    const material = airMaterial(recipe);
    if (!material) return failed({ kind: 'part-not-in-yet', what: 'gas optics at this pressure and gravity' });
    return airOver({
      recipe, seed: bodySeed,
      lighting: point => skyLighting(light.value, point, (recipe.gases.o2 ?? 0) > 0, ground?.ok ? toBall(ground.value) : undefined),
      cells: (point, radiusM) => airCellSteps(clouds.value, weather.value, waters?.ok ? waters.value : undefined, point, radiusM, giant),
      state: airUnder(weather.value, material, recipe),
    });
  } };
}
