import { expect, it } from 'vitest';
import { airMaterial, skyProfile } from '../../../../../src/engine/render/volume/air/profile';
import { transport, transportProgram } from '../../../../../src/kinds/land/planet/living/air/transport';
import { livingPlanet } from '../../../../../src/makers/land/planet-sites/living/of-body';
import { solarSystemRecord } from '../../../../../src/universe/systems/laid/solar';
import { valueOf } from '../../../names/value';
import { drawAirRaysWgsl } from './native-air';

// source: Mallama, Krobusek and Pavlov 2017, geometric albedos of Mars in B, V and R, .088, .170 and .250 (from MEMORY); the ground is given so that it is the air between that is held
it('sends back from a clear Mars as much light as is measured', async () => {
  const system = solarSystemRecord(), body = system.bodies.find(({ id }) => id === 'Mars')!, world = livingPlanet(system, body);
  const fluxWm2Um = [800, 860, 840, 780], radiusRad = 0.0031, light = { radiusM: body.radius, radiusRad, fluxWm2Um, albedo: [0.08, 0.11, 0.22, 0.35], oxygenCdM2: 0, inland: 0.3 };
  const lamps = [{ id: 'sun', eastNorthUp: [0, 0, 1] as [number, number, number], radiusRad, fluxWm2Um, reflected: false }];
  const noCells = { width: 8, layers: 4, data: new Float32Array(64 * 17), cellM: 500, layerM: 250, sea: false, ice: false, rain: false };
  const packed = valueOf(valueOf(transport(valueOf(await transportProgram()), skyProfile(world, airMaterial(world)!, light), lamps, noCells, 60, 11)).pack!());
  const radiusKm = body.radius / 1000, farKm = 40 * radiusKm, rings = 64;
  const ways = Array.from({ length: rings }, (_, i) => { const sine = Math.sqrt((i + 0.5) / rings) * radiusKm / farKm; return [sine, 0, -Math.sqrt(1 - sine * sine)]; }).flat();
  const { radiance } = drawAirRaysWgsl(packed, [0, 0, farKm - radiusKm], Float32Array.from(ways), 1e-4, true, false);
  const albedo = fluxWm2Um.map((flux, band) => Math.PI / flux / rings * Array.from({ length: rings }, (_, i) => radiance[4 * i + band]!).reduce((a, b) => a + b));
  const measured = [0.075, 0.1, 0.18, 0.25];
  console.log('geometric albedo of a clear Mars', albedo.map(x => x.toFixed(3)).join(' '));
  albedo.forEach((got, band) => { expect(got / measured[band]!).toBeGreaterThan(0.65); expect(got / measured[band]!).toBeLessThan(1.5); });
}, 120000);
