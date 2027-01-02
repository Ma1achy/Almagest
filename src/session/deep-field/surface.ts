import { solarLuminosityW } from '../../core/physics/constants';
import { irradianceWm2 } from '../../core/physics/light/stellar';
import { groundLaw } from '../../engine/simulate/worlds/grown';
import type { InsideProfile } from '../../makers/cosmos/interiors/records';
import type { SurfacePast } from '../../makers/cosmos/interiors/past/surface';
import type { SurfaceRecipe } from '../../makers/land/planet-sites/living/gives';
import { iceBound } from '../../makers/land/planet-sites/living/crust';
import { livingPlanet } from '../../makers/land/planet-sites/living/of-body';
import { sortOf } from '../../makers/land/planet-sites/made';
import { molar, wet } from '../../makers/land/planet-sites/living/record';
import { derive, LIQUID } from '../../makers/land/terrain/history/world';
import { AU, type Body, type StarSystem } from '../../universe/systems/record';
import { surfaceToday } from '../star-systems/surface';

export function crustSurface(system: StarSystem, body: Body, inside: InsideProfile, dated?: SurfacePast): SurfaceRecipe | undefined {
  const { land, radiusM } = surfaceToday(system, body, inside);
  if (!land) return undefined;
  const planet = dated ? livingPlanet(system, body, inside, dated.now) : land.planet ?? livingPlanet(system, body);
  const sky = planet.sky;
  if (!sky) return undefined;
  const fluxWm2 = sky.suns.reduce((sum, sun) => sum + sun.fluxWm2, 0);
  const weightedK = sky.suns.reduce((sum, sun) => sum + sun.fluxWm2 * sun.teffK, 0);
  if (!(fluxWm2 > 0)) return undefined;
  const earthFluxWm2 = irradianceWm2(solarLuminosityW, AU);
  const weatherAt = (ageGyr: number, pressurePa: number, warmthK: number, lightWm2: number, liquid: boolean) => derive({
    g: planet.gravity, p: pressurePa, mu: molar(planet.gases), sun: lightWm2 / earthFluxWm2, star: weightedK / fluxWm2,
    liquid: liquid ? LIQUID.water : null, age: ageGyr * 1e9, day: Math.abs(sky.spinS),
    o2: planet.gases.o2, surfaceWarmthK: warmthK,
  });
  const current = weatherAt(planet.age, planet.pressure, planet.warmth, dated?.now.lightWm2 ?? fluxWm2, dated ? dated.now.sea === 'liquid' : wet(planet));
  const formerSeas = dated?.formerSeas.map(({ fromGyr, toGyr, water }) => ({
    fromYearsAgo: (planet.age - fromGyr) * 1e9, toYearsAgo: (planet.age - toGyr) * 1e9,
    weather: { ...weatherAt(water.ageGyr, water.airPa, water.warmthK, water.lightWm2, true), heat: water.heatWm2 },
  }));
  const weathering = { ...current, year: sky.yearS, crust: planet.crust, heat: body.intrinsicFluxWm2 ?? dated?.now.heatWm2 ?? inside.heat.surfaceFluxWm2, formerSeas };
  const craterSpanGyr = dated?.airLostAtGyr === undefined ? undefined : planet.age - dated.airLostAtGyr;
  const shell = !land.small && iceBound(planet, inside) && (!land.made || sortOf(land.made) === 'moon') && groundLaw(system, body, land.oldestGyr, true);
  if (shell) {
    const { planet: _dry, grown: _grown, close: _close, ...bare } = land;
    return { land: { ...bare, made: shell, craterSpanGyr, weathering }, radiusM, weathering, past: dated, planet };
  }
  const ground = dated ? { ...land, ...land.planet && { planet }, craterSpanGyr, weathering } : land;
  return { land: ground, radiusM, weathering, past: dated, planet };
}
