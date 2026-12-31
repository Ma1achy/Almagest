import { failed, succeeded } from '../../../core/result';
import type { Clouds } from '../../../engine/render/volume/clouds/gives';
import type { Sphere } from '../../../engine/simulate/worlds/scene';
import { weatherWorldFromPlanet } from '../../../kinds/land/planet/living/air/weather-climate';
import { cloudsFrom } from '../../../kinds/land/weather/face';
import { PAINT_UM } from '../../../makers/land/planet-sites/land/paint';
import { siteOf } from '../../../makers/land/planet-sites/site-place';
import { recordedSite, type StandingWater } from '../../../makers/land/terrain/site';
import type { ClimateMean } from '../../../makers/land/weather';
import type { Weather } from '../../../makers/land/weather/gives';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { YEAR_S } from '../../../universe/time/clock';
import { lightHere } from '../../surface/sphere';
import { openWeather } from '../../world-fields/weather/face';
import { climateSky, facesUnder } from './giant';
import type { Design } from './index';
import { designWaters } from './waters';

type OpenSky = NonNullable<StandingWater['sky']>;

export function openSeaOf(design: Design, body: string | undefined): { sphere: Sphere; sky: OpenSky; windMS: StandingWater['windMS'] } | undefined {
  const sphere = design.scene.spheres.find(({ id }) => id === body), site = sphere?.land && siteOf(sphere.land.made);
  const standing = site ? recordedSite(site.site, PAINT_UM).standing : undefined;
  return sphere?.planet && standing?.sky && { sphere, sky: standing.sky, windMS: standing.windMS };
}

// source: OURS, one climate over the whole of a recorded sea: its own wind and the covers its record names
function climateOf({ humidity, heaps, decks, high }: OpenSky, warmthK: number, [windEastMS, windNorthMS]: StandingWater['windMS']): ClimateMean {
  return { sampleAt: () => ({
    seaLevelTemperatureK: warmthK, dayWaveK: 0, elevationM: 0, seaShare: 1, precipitationMYr: 1, relativeHumidity: humidity,
    meanWindEastMS: windEastMS, meanWindNorthMS: windNorthMS, inlandShare: 0, upwindSlope: 0, ridgeHeightM: 0, ridgeHalfWidthM: 1, leeDistanceM: 0,
    meanHeapsCover: heaps, meanDecksCover: decks, meanHighCover: high,
  }) };
}

export function seaWeather(asked: PlaceAsked, design: Design, body: string | undefined): Answer<Weather> {
  const sea = openSeaOf(design, body), planet = sea?.sphere.planet, sky = sea && climateSky(design, sea.sphere, YEAR_S);
  if (!sea || !planet || !sky) return failed({ kind: 'nothing-there', address: asked.address, what: 'an open sea under a star in this design' });
  return openWeather(weatherWorldFromPlanet(planet, sea.sphere.radiusM, sky), climateOf(sea.sky, planet.warmth, sea.windMS), asked);
}

export async function seaClouds(asked: PlaceAsked, design: Design, body: string | undefined, take: Take): Promise<Answer<Clouds>> {
  const weather = seaWeather(asked, design, body), sphere = openSeaOf(design, body)?.sphere;
  if (!weather.ok) return weather;
  const over = facesUnder(asked, {
    weather: async () => weather,
    light: () => lightHere(take, asked),
    waters: () => designWaters(asked, design, body),
    crust: async () => succeeded({ surface: sphere && { ...sphere, planet: sphere.planet } }),
  });
  return cloudsFrom(over, design.seed).of(asked);
}
