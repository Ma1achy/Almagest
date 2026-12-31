import { exitanceWm2 } from '../../../core/physics/light/stellar';
import { failed, succeeded } from '../../../core/result';
import type { Clouds } from '../../../engine/render/volume/clouds/gives';
import { weatherWorldFromPlanet } from '../../../kinds/land/planet/living/air/weather-climate';
import { cloudsFrom } from '../../../kinds/land/weather/face';
import type { ClimateSky } from '../../../makers/land/climate';
import type { Weather } from '../../../makers/land/weather/gives';
import type { Sphere } from '../../../engine/simulate/worlds/scene';
import type { Answer, Face, FaceName, PlaceAsked, Take } from '../../../universe/address/faces';
import { lightHere } from '../../surface/sphere';
import { openWeather } from '../../world-fields/weather/face';
import type { Design } from './index';

// source: Jupiter's year (NASA fact sheet); a design tells no orbit, and the seasons of a giant this far out change little
const YEAR_S = 3.743e8;

export const giantOf = (design: Design, body: string | undefined) => design.scene.spheres.find(({ id, planet }) => id === body && planet?.giant);

export function climateSky(design: Design, sphere: Sphere, yearS: number): ClimateSky | undefined {
  const { planet } = sphere, sun = design.scene.spheres.find(({ albedo, temperatureK }) => albedo === undefined && temperatureK > 0);
  if (!planet || !sun) return;
  const awayM = Math.hypot(...sun.position.map((x, i) => x - sphere.position[i]!));
  return {
    yearS, spinS: Math.abs(sphere.spin?.periodS ?? planet.day), spinWay: 1, locked: false, tiltRad: planet.tilt, eccentricity: 0, perihelionTurn: 0, yearTurn0: 0, noonTurn0: 0,
    suns: [{ fluxWm2: exitanceWm2(sun.temperatureK) * (sun.radiusM / awayM) ** 2, teffK: sun.temperatureK, companion: false }],
  };
}

export function giantWeather(asked: PlaceAsked, design: Design, body: string | undefined): Answer<Weather> {
  const sphere = giantOf(design, body), planet = sphere?.planet;
  const sky = sphere && climateSky(design, sphere, YEAR_S);
  if (!sphere || !planet || !sky) return failed({ kind: 'nothing-there', address: asked.address, what: 'a giant in this design' });
  return openWeather(weatherWorldFromPlanet(planet, sphere.radiusM, sky), undefined, asked);
}

type Asked = Partial<Record<FaceName, Face<unknown>['of']>>;
export const facesUnder = (asked: PlaceAsked, given: Asked): Take => (async (name: FaceName) => {
  const of = given[name] ?? (async (): Promise<Answer<never>> => failed({ kind: 'nothing-there', address: asked.address, what: name + ' of this design' }));
  return succeeded({ of });
}) as Take;

export async function giantClouds(asked: PlaceAsked, design: Design, body: string | undefined, take: Take): Promise<Answer<Clouds>> {
  const weather = giantWeather(asked, design, body);
  if (!weather.ok) return weather;
  return cloudsFrom(facesUnder(asked, { weather: async () => weather, light: () => lightHere(take, asked) }), design.seed).of(asked);
}
