import { toBall } from '../../../../../makers/land/planet-sites/land/ground/datum-radius';
import { len, unit } from '../../../../../core/math/vec';
import { gasScaleM } from '../../../../../core/physics/matter/gas-scale';
import { byName } from '../../../../../core/random/chain';
import { failed, succeeded } from '../../../../../core/result';
import { dropSizes, rainSizes } from '../../../../../engine/render/light/sky/solve';
import { skyLighting, type Lighting } from '../../../../../engine/render/light/sky/lamps';
import { airMaterial, airTopM, skyProfile, type Boundary } from '../../../../../engine/render/volume/air/profile';
import { vacuumView } from '../../../../../engine/render/volume/air/vacuum';
import { atPlace } from '../../../../../engine/run/fields/addressed';
import { atOnce } from '../../../../../makers/cosmos/galaxy/slices';
import type { Weather } from '../../../../../makers/land/weather/gives';
import type { Air } from '../../../../../makers/land/planet-sites/air';
import { fromBody, type Planet } from '../../../../../makers/land/planet-sites/living/record';
import type { Answer, Faces, Spot, Take } from '../../../../../universe/address/faces';
import { placeKey, placeParts } from '../../../../../universe/address/place-key';
import type { AirColumn, AirField, AirKept, AirOptics, AirView } from '../../../../../universe/systems/air/gives';
import { airCells, type AirCells } from './cells';
import { pressuresAround, steppedBoundary, steppedK } from './steps';
import { transportSteps, transportProgram } from './transport';

export interface AirMakings {
  readonly recipe: Planet;
  readonly seed: number;
  readonly lighting: (point: Spot) => ReturnType<typeof skyLighting>;
  readonly cells: (point: Spot, radiusM: number) => Answer<AirCells>;
  readonly state: (point: Spot) => Answer<{ readonly air: Air; readonly radiusM: number; readonly dust: NonNullable<Boundary['dust']>; readonly reasons: readonly string[]; readonly inland?: number }>;
}

export const airUnder = (weather: Weather, material: Air): AirMakings['state'] => point => {
  const sample = weather.at({ ...point, heightM: 0 }, 'sustained');
  if (!sample.ok) return sample;
  const { surfacePressurePa: pressurePa, surfaceTemperatureK: temperatureK, inlandShare: inland, radiusM, sky, wind, reasons } = sample.value;
  return succeeded({ air: { ...material, pressurePa, temperatureK }, radiusM, reasons, inland,
    dust: { opticalDepth: sky.dust.opticalDepth, mixedDepthM: wind.mixedDepthM } });
};

export async function airOver({ recipe, seed, lighting, cells, state }: AirMakings): Promise<Answer<AirField>> {
  const program = await transportProgram();
  if (!program.ok) return program;
  return succeeded({ at(spot): Answer<AirColumn> {
    const length = len(spot.direction), heightM = spot.heightM ?? 0;
    if (!(length > 0 && heightM >= 0 && spot.cellM > 0 && Number.isFinite(length + heightM + spot.cellM)))
      return failed({ kind: 'outside-law', law: 'air', says: 'Give a direction, a positive cell width and a nonnegative height in metres.' });
    const point = { direction: unit(spot.direction, length), cellM: spot.cellM, heightM };
    const here = state(point);
    if (!here.ok) return here;
    const { air, radiusM, dust, reasons, inland } = here.value, { pressurePa, temperatureK } = air;
    const world = { ...recipe, pressure: pressurePa, warmth: temperatureK };
    const scaleM = gasScaleM(air, world.gravity);
    const topM = airTopM(scaleM, radiusM);
    const filling = (): Answer<{ readonly filled: AirCells; readonly lit: Lighting; readonly boundary: Boundary }> => {
      const lit = lighting(point);
      if (!lit.ok) return lit;
      const filled = cells(point, radiusM);
      if (!filled.ok) return filled;
      const { lamps, albedo, oxygenCdM2 } = lit.value;
      return succeeded({ filled: filled.value, lit: lit.value, boundary: { ...lamps[0]!, radiusM, albedo, oxygenCdM2, dust, inland } });
    };
    const optics = (): Answer<AirOptics> => {
      const inside = filling();
      if (!inside.ok) return inside;
      const { filled, boundary } = inside.value, stepped = steppedBoundary(boundary), { radiusRad } = stepped, warmth = steppedK(temperatureK);
      return succeeded({
        solves: pressuresAround(pressurePa).map(({ pressurePa: pressure, share }) => ({ share,
          ask: { radiusRad, profile: skyProfile({ ...world, pressure, warmth }, { ...air, pressurePa: pressure, temperatureK: warmth }, stepped) } })),
        drop: { sizes: dropSizes(filled), radiusRad }, ...filled.rain && { rain: { sizes: rainSizes(filled), radiusRad } },
      });
    };
    const opening = function* (kept?: AirKept): Generator<void, Answer<AirView>> {
      const inside = filling();
      if (!inside.ok) return inside;
      const { filled, lit: { lamps, nightWm2SrUm }, boundary } = inside.value, profile = skyProfile(world, air, boundary);
      const view = yield* transportSteps(program.value, profile, lamps, filled, heightM, seed, nightWm2SrUm, kept);
      return view.ok ? succeeded({ ...view.value, volume: { ...view.value.volume, radiusM, topM } }) : view;
    };
    return succeeded({ pressurePa, temperatureK, radiusM, scaleM, topM, hazeOpticalDepth: air.dust.depth,
      dustOpticalDepth: dust.opticalDepth, why: [...reasons, 'Gas scale height ' + scaleM + ' m at ' + pressurePa + ' Pa.'],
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
    const weather = await atPlace(take, 'weather', place);
    if (!weather.ok) return weather;
    const clouds = await atPlace(take, 'clouds', place);
    if (!clouds.ok) return clouds;
    const ground = giant ? undefined : await atPlace(take, 'ground', place);
    if (ground && !ground.ok && ground.error.kind !== 'nothing-there') return ground;
    const waters = giant ? undefined : await atPlace(take, 'waters', place);
    if (waters && !waters.ok && waters.error.kind !== 'nothing-there') return waters;
    const bodySeed = byName(seed, 'body', address);
    const recipe = (ground?.ok ? ground.value.land?.planet : undefined) ?? fromBody(body, bodySeed, system.spec.age);
    const material = airMaterial(recipe);
    if (!material) return failed({ kind: 'part-not-in-yet', what: 'gas optics at this pressure and gravity' });
    return airOver({
      recipe, seed: bodySeed,
      lighting: point => skyLighting(light.value, point, (recipe.gases.o2 ?? 0) > 0, ground?.ok ? toBall(ground.value) : undefined),
      cells: (point, radiusM) => airCells(clouds.value, weather.value, waters?.ok ? waters.value : undefined, point, radiusM, giant),
      state: airUnder(weather.value, material),
    });
  } };
}
