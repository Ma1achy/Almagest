import { digestText } from '../../../core/random/mix';
import { failed, succeeded, unhandled } from '../../../core/result';
import { weatherWorldFromPlanet } from '../../../kinds/land/planet/living/air/weather-climate';
import { giantPlanet } from '../../../makers/land/planet-sites/living/of-body';
import { activeStormsAt, stormTrack, weatherAt, windAt, windOfColumn, type ClimateMean, type StormTrackPoint, type WeatherError, type WeatherSample, type WeatherWorld } from '../../../makers/land/weather';
import type { Weather } from '../../../makers/land/weather/gives';
import { specificGasConstant } from '../../../makers/land/weather/records';
import { nameRain, rainSteps, type RainTable } from '../../../makers/land/weather/sky/rain-share';
import type { PrecipitationState } from '../../../makers/land/weather/sky/cloud-kinds';
import type { Answer, AnswerFault, Faces, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';

function weatherFault(fault: WeatherError, address: string): AnswerFault {
  switch (fault.kind) {
    case 'no-atmosphere': return { kind: 'nothing-there', address, what: 'an atmosphere' };
    case 'climate-not-in-yet': return { kind: 'part-not-in-yet', what: 'climate forcing for this atmosphere' };
    case 'invalid-altitude': return { kind: 'outside-law', law: 'weather', says: `Give a non-negative height in metres. Received ${fault.altitudeM}` };
    case 'invalid-direction': return { kind: 'outside-law', law: 'weather', says: 'Give a non-zero direction' };
    case 'invalid-span': return { kind: 'outside-law', law: 'weather', says: 'The end of a weather interval must follow the start' };
    case 'invalid-tile': return { kind: 'outside-law', law: 'weather', says: fault.reason };
    default: return unhandled(fault);
  }
}

function liquidRainMmH(precipitation: PrecipitationState): number {
  switch (precipitation.kind) {
    case 'drizzle':
    case 'rain': return precipitation.groundRateMmH;
    case 'freezing-rain':
    case 'sleet':
    case 'snow':
    case 'hail':
    case 'none': return 0;
    default: return unhandled(precipitation.kind);
  }
}

interface Causes { readonly world: WeatherWorld; readonly forcing?: ClimateMean; readonly rainOf?: string }

async function causesOf(take: Take, asked: PlaceAsked): Promise<Answer<Causes>> {
  const planets = await take('planet');
  if (!planets.ok) return planets;
  const found = await planets.value.of(asked);
  if (!found.ok) return found;
  const { system, body } = found.value;
  if (body.make === 'giant' || body.make === 'neptune') {
    const giant = giantPlanet(system, body);
    return giant.sky ? succeeded({ world: weatherWorldFromPlanet(giant, body.radius, giant.sky) })
      : failed({ kind: 'part-not-in-yet', what: 'orbital sunlight for this atmosphere' });
  }
  const crust = await take('crust');
  if (!crust.ok) return crust;
  const opened = await crust.value.of(asked);
  if (!opened.ok) return opened;
  const surface = opened.value.surface;
  if (!surface?.planet) return failed({ kind: 'part-not-in-yet', what: 'the surface and atmospheric inputs to the weather' });
  const { planet, land, radiusM } = surface;
  if (!(planet.pressure > 0)) return failed({ kind: 'nothing-there', address: asked.address, what: 'an atmosphere' });
  const climates = await take('climate');
  if (!climates.ok) return climates;
  const climate = await climates.value.of(asked);
  if (!climate.ok) return climate;
  const { forcing, sky } = climate.value, rainOf = digestText(JSON.stringify([planet, land, radiusM]));
  nameRain(sky, rainOf);
  return succeeded({ world: weatherWorldFromPlanet(planet, radiusM, sky), forcing, rainOf });
}

export function weatherFrom(take: Take): Faces['weather'] {
  return { of: async (asked): Promise<Answer<Weather>> => {
    const causes = await causesOf(take, asked);
    return causes.ok ? openWeather(causes.value.world, causes.value.forcing, asked) : causes;
  } };
}

// source: OURS, what falls in a year in each band of latitude, over what the climate gives there: nothing where no climate is solved
export async function* rainTableSteps(take: Take, asked: PlaceAsked): AsyncGenerator<void, Answer<RainTable | undefined>> {
  const causes = await causesOf(take, asked);
  if (!causes.ok) return causes;
  const { world, forcing, rainOf } = causes.value;
  if (!forcing || rainOf === undefined) return succeeded(undefined);
  const made = yield* rainSteps(world, forcing, weatherAt);
  return made.ok ? succeeded({ of: rainOf, bands: made.value }) : failed(weatherFault(made.error, asked.address));
}

export function openWeather(world: WeatherWorld, forcing: ClimateMean | undefined, asked: PlaceAsked): Answer<Weather> {
  const storms = activeStormsAt(world, forcing, asked.moment);
  if (!storms.ok) return failed(weatherFault(storms.error, asked.address));
  const datedStorms = storms.value;
  function atDate({ direction, cellM, heightM = 10 }: Spot, moment: Moment, wind?: 'sustained', events?: 'lightning'): Answer<WeatherSample & { readonly densityKgM3: number }> {
    const sample = weatherAt(world, forcing, direction, heightM, moment, {
      detailM: cellM, storms: moment === asked.moment ? datedStorms : undefined,
      includeGusts: wind !== 'sustained', lightning: events === 'lightning',
    });
    if (!sample.ok) return failed(weatherFault(sample.error, asked.address));
    const { pressurePa, temperatureK, mixingRatioKgKg } = sample.value;
    // source: ideal gas law for dry gas and vapour with the mixing ratio expressed per kg of dry gas.
    const gasConstantJKgK = (specificGasConstant(world) + mixingRatioKgKg * world.vapour.gasConstantJKgK) / (1 + mixingRatioKgKg);
    return succeeded({ ...sample.value, densityKgM3: pressurePa / (gasConstantJKgK * temperatureK) });
  }
  return succeeded({
    storms: datedStorms,
    at: (spot, wind, events) => atDate(spot, asked.moment, wind, events),
    dated: (spot, moment) => atDate(spot, moment, 'sustained'),
    windMS({ direction, cellM, heightM = 10 }) {
      const wind = windAt(world, forcing, direction, heightM, asked.moment, { detailM: cellM, storms: datedStorms });
      return wind.ok ? succeeded(wind.value.velocityMS) : failed(weatherFault(wind.error, asked.address));
    },
    ...!world.giant && {
      windAt({ direction, cellM, heightM = 10 }: Spot) {
        const wind = windOfColumn(world, forcing, direction, heightM, asked.moment, { detailM: cellM, storms: datedStorms, includeGusts: false });
        return wind.ok ? succeeded({ ...wind.value.wind, pressureAnomalyPa: wind.value.stormOut.pressureAnomalyPa }) : failed(weatherFault(wind.error, asked.address));
      },
      rainAt(spot: Spot, moment: Moment) {
        const sample = atDate(spot, moment, 'sustained');
        return sample.ok ? succeeded(liquidRainMmH(sample.value.sky.precipitation)) : sample;
      },
    },
    track(storm, samples): Answer<readonly StormTrackPoint[]> {
      const tracked = stormTrack(world, forcing, storm.id, storm.birthMoment, storm.deathMoment, samples);
      return tracked.ok ? tracked : failed(weatherFault(tracked.error, asked.address));
    },
  });
}
