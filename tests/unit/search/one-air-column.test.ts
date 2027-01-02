import { expect, it } from 'vitest';
import { airMaterial, skyProfile } from '../../../src/engine/render/volume/air/profile';
import { livingPlanet } from '../../../src/makers/land/planet-sites/living/of-body';
import { planetFields } from '../../../src/search/field/world/planet';
import type { FieldSite } from '../../../src/search/field/site';
import { solarSystemRecord } from '../../../src/universe/systems/laid/solar';

const system = solarSystemRecord(), pressure = planetFields.find(({ id }) => id === 'planet.column')!;

it.each(['Earth', 'Mars', 'Venus', 'Titan'])('tells over %s at every height the pressure that the air in the optics bears', id => {
  const body = system.bodies.find(one => one.id === id)!, planet = livingPlanet(system, body), air = airMaterial(planet)!;
  const words = skyProfile(planet, air, { radiusM: body.radius, radiusRad: .005, fluxWm2Um: [1, 1, 1, 1], albedo: [.1, .1, .1, .1], oxygenCdM2: 0 }), [bands, rows] = new Uint32Array(words.buffer, 0, 2), topM = words[7]!;
  const density = words.subarray(10 + 4 * bands!, 10 + 4 * bands! + rows!), at = (i: number) => topM * (i / (rows! - 1)) ** 2, above = new Float64Array(rows!);
  // What lies over a height weighs on it, summed from the top down
  const fallM = (i: number) => (at(i + 1) - at(i)) / Math.log(density[i]! / density[i + 1]!);
  above[rows! - 1] = density[rows! - 1]! * fallM(rows! - 2);
  for (let i = rows! - 2; i >= 0; i--) above[i] = above[i + 1]! + (density[i]! - density[i + 1]!) * fallM(i);
  for (const heightM of [0, 5e3, 2e4, 8e4]) {
    if (heightM > .8 * topM) continue;
    const place = Math.sqrt(heightM / topM) * (rows! - 1), low = Math.floor(place), borne = above[low]! * (above[low + 1]! / above[low]!) ** (place - low);
    const told = pressure.sample!({ planet: () => planet, point: { altitudeM: heightM } } as unknown as FieldSite) as number;
    expect(told / planet.pressure / (borne / above[0]!), heightM + ' m').toBeCloseTo(1, 2);
  }
});
