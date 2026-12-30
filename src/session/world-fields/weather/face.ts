import { failed, succeeded, unhandled } from '../../../core/result';
import { weatherWorldFromPlanet } from '../../../kinds/land/planet/living/air/weather-climate';
import { livingPlanet } from '../../../makers/land/planet-sites/living/of-body';
import { activeStormsAt, stormTrack, weatherAt, windAt, type ClimateMean, type StormTrackPoint, type WeatherError, type WeatherSample, type WeatherWorld } from '../../../makers/land/weather';
import type { Weather } from '../../../makers/land/weather/gives';
import { specificGasConstant } from '../../../makers/land/weather/records';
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

export function weatherFrom(take: Take): Faces['weather'] {
  return { of: async (asked): Promise<Answer<Weather>> => {
    const planets = await take('planet');
    if (!planets.ok) return planets;
    const found = await planets.value.of(asked);
    if (!found.ok) return found;
    const { system, body } = found.value;
    if (body.make === 'giant' || body.make === 'neptune') {
      const giant = livingPlanet(system, body);
      return giant.sky ? openWeather(weatherWorldFromPlanet(giant, body.radius, giant.sky), undefined, asked)
        : failed({ kind: 'part-not-in-yet', what: 'orbital sunlight for this atmosphere' });
    }
    const crust = await take('crust');
    if (!crust.ok) return crust;
    const opened = await crust.value.of(asked);
    if (!opened.ok) return opened;
    const surface = opened.value.surface;
    if (!surface?.planet) return failed({ kind: 'part-not-in-yet', what: 'the surface and atmospheric inputs to the weather' });
    const { planet, radiusM } = surface;
    if (!(planet.pressure > 0)) return failed({ kind: 'nothing-there', address: asked.address, what: 'an atmosphere' });
    const climates = await take('climate');
    if (!climates.ok) return climates;
    const climate = await climates.value.of(asked);
    if (!climate.ok) return climate;
    const { forcing, sky } = climate.value;
    return openWeather(weatherWorldFromPlanet(planet, radiusM, sky), forcing, asked);
  } };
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
