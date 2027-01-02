import { AU, SUN_K, SUN_M, gravity, worldSeed, type Body, type StarSystem } from '../../../../../universe/systems/record';
import { failed, succeeded, type Result } from '../../../../../core/result';
import type { LineageFault, LineageWorld } from './setting';
import { usualWorld } from './world';

// source: black body at 1 AU with no albedo, 278.6 K, and an albedo of 0.3 (the Earth)
const bareK = (fluxEarth: number) => 278.6 * Math.sqrt(Math.sqrt(Math.max(0, fluxEarth * 0.7)));

export function worldOfBody(system: StarSystem, body: Body, ageGyr: number): Result<LineageWorld, LineageFault> {
  const host = system.bodies.find(b => b.id === body.about), star = host?.kind === 'star' ? host : system.bodies.find(b => b.kind === 'star');
  const orbit = host?.kind === 'star' ? body.orbit : host?.orbit;
  if (!star || !orbit) return failed({ kind: 'nothing-there', address: body.id, what: 'star that this world goes round' });
  const fluxEarth = (star.temperature / SUN_K) ** 4 * (star.radius / SUN_M) ** 2 / ((orbit.a / AU) * (orbit.a / AU));
  return succeeded(usualWorld(worldSeed(system, body), {
    ageGyr, radiusM: body.radius, gravityMS2: gravity(body), pressurePa: body.air, starTempK: star.temperature, fluxEarth, greenhouseK: Math.max(0, body.warmth - bareK(fluxEarth)),
  }));
}
