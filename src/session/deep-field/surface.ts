import { solarLuminosityW } from '../../core/physics/constants';
import { irradianceWm2 } from '../../core/physics/light/stellar';
import type { InsideProfile } from '../../makers/cosmos/interiors/records';
import type { SurfaceRecipe } from '../../makers/land/planet-sites/living/gives';
import { livingPlanet } from '../../makers/land/planet-sites/living/of-body';
import { molar, wet } from '../../makers/land/planet-sites/living/record';
import { derive, LIQUID } from '../../makers/land/terrain/history/world';
import { AU, type Body, type StarSystem } from '../../universe/systems/record';
import { surfaceOf } from '../star-systems/surface';

export function crustSurface(system: StarSystem, body: Body, inside: InsideProfile): SurfaceRecipe | undefined {
  const { land, radiusM } = surfaceOf(system, body, inside);
  if (!land) return undefined;
  const planet = land.planet ?? livingPlanet(system, body);
  const sky = planet.sky;
  if (!sky) return undefined;
  const fluxWm2 = sky.suns.reduce((sum, sun) => sum + sun.fluxWm2, 0);
  const weightedK = sky.suns.reduce((sum, sun) => sum + sun.fluxWm2 * sun.teffK, 0);
  if (!(fluxWm2 > 0)) return undefined;
  const weathering = derive({
    g: planet.gravity, p: planet.pressure, mu: molar(planet.gases),
    sun: fluxWm2 / irradianceWm2(solarLuminosityW, AU), star: weightedK / fluxWm2,
    liquid: wet(planet) ? LIQUID.water : null, age: inside.ageGyr * 1e9,
    day: Math.abs(sky.spinS), o2: planet.gases.o2,
  });
  return { land, radiusM, weathering: {
    ...weathering, T: planet.warmth, year: sky.yearS, crust: planet.crust, heat: inside.heat.surfaceFluxWm2,
  } };
}
