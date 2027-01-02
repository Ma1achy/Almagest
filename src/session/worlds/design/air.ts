import { dot, len, unit, type Vector3 } from '../../../core/math/vec';
import { lightSpeedUmS } from '../../../core/physics/constants';
import { planckHz } from '../../../core/physics/light/planck';
import { byName } from '../../../core/random/chain';
import { failed, succeeded } from '../../../core/result';
import { skyBandsUm } from '../../../engine/render/light/sky/bands';
import type { Lighting } from '../../../engine/render/light/sky/lamps';
import { airMaterial } from '../../../engine/render/volume/air/profile';
import type { Sphere } from '../../../engine/simulate/worlds/scene';
import { airCellSteps, type AirCells } from '../../../kinds/land/planet/living/air/cells';
import { airOver, airUnder } from '../../../kinds/land/planet/living/air/face';
import { localEastNorth } from '../../../makers/land/weather/math';
import type { Answer, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import type { AirField } from '../../../universe/systems/air/gives';
import type { Moment } from '../../../universe/time/clock';
import { VT_INTERIOR } from '../../../universe/web/lattice';
import { starsOver } from '../../surface/sphere';
import { giantClouds, giantOf, giantWeather } from './giant';
import type { Design } from './index';

const wm2SrUm = (temperatureK: number, um: number) => planckHz(lightSpeedUmS / um, temperatureK) * lightSpeedUmS / um ** 2;

function lightingOver(design: Design, sphere: Sphere, moment: Moment, { direction }: Spot): Answer<Lighting> {
  const up = unit(direction), { east, north } = localEastNorth(up), stars = starsOver(design, sphere, moment);
  if (!stars.length) return failed({ kind: 'part-not-in-yet', what: 'illuminating star in the design' });
  const lamps = stars.map(({ id, radiusM, positionM, temperatureK }) => {
    const awayM = len(positionM), way = unit(positionM, awayM) as Vector3;
    return { id, eastNorthUp: [dot(way, east), dot(way, north), dot(way, up)] as const, radiusRad: Math.asin(radiusM / awayM), reflected: false,
      fluxWm2Um: skyBandsUm.map(um => Math.PI * (radiusM / awayM) ** 2 * wm2SrUm(temperatureK, um)) };
  }).map(lamp => ({ ...lamp, eastNorthUp: [...lamp.eastNorthUp] as Vector3 }));
  const power = ({ fluxWm2Um }: typeof lamps[number]) => fluxWm2Um.reduce((sum, flux) => sum + flux, 0);
  return succeeded({ lamps: lamps.sort((a, b) => power(b) - power(a)), albedo: skyBandsUm.map(() => sphere.albedo ?? 0), oxygenCdM2: 0, nightWm2SrUm: skyBandsUm.map(() => 0) });
}

// source: src/kinds/land/weather/rust/src/light/tables/request.rs air_cells, one plane of ground and two layers of four matters
const CLEAR_LAYERS = 2, CLEAR_PLANES = 1 + 4 * CLEAR_LAYERS;

function* clearCells({ cellM }: Spot): Generator<void, Answer<AirCells>> {
  yield;
  return succeeded({ data: new Float32Array(CLEAR_PLANES * VT_INTERIOR ** 2), width: VT_INTERIOR, layers: CLEAR_LAYERS, cellM, layerM: cellM, sea: false, ice: false, rain: false });
}

export async function designAir(asked: PlaceAsked, design: Design, body: string | undefined, take: Take): Promise<Answer<AirField>> {
  const sphere = design.scene.spheres.find(({ id }) => id === body), recipe = sphere?.planet ?? sphere?.groundDesign?.airRecipe;
  const nothing = failed({ kind: 'nothing-there', address: asked.address, what: 'a world for air' } as const);
  if (!sphere || !recipe) return nothing;
  const seed = byName(design.seed, 'body', asked.address), lighting = (point: Spot) => lightingOver(design, sphere, asked.moment, point);
  if (!giantOf(design, body)) {
    const { air, radiusM } = sphere;
    if (!air) return nothing;
    return airOver({ recipe, seed, lighting, cells: clearCells,
      state: () => succeeded({ air, radiusM, dust: { opticalDepth: 0, mixedDepthM: 0 }, reasons: ['The air of ' + design.name + ' as its design gives it.'] }) });
  }
  const weather = giantWeather(asked, design, body);
  if (!weather.ok) return weather;
  const clouds = await giantClouds(asked, design, body, take);
  if (!clouds.ok) return clouds;
  const material = airMaterial(recipe);
  if (!material) return failed({ kind: 'part-not-in-yet', what: 'gas optics at this pressure and gravity' });
  return airOver({ recipe, seed, lighting, state: airUnder(weather.value, material, recipe),
    cells: (point, radiusM) => airCellSteps(clouds.value, weather.value, undefined, point, radiusM, true) });
}
