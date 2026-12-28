import type { Orbit, StarSystem } from '../../../../universe/systems/record';

// source: distance at apocentre, as in session/flight-planets.ts
const apocentreM = (orbit: Orbit) => orbit.a * (1 + orbit.e);

export function systemReachM(record: StarSystem) {
  let reachM = 0;
  for (const body of record.bodies) reachM = Math.max(reachM, body.radius + (body.orbit ? apocentreM(body.orbit) : 0));
  for (const pair of record.pairs) reachM = Math.max(reachM, apocentreM(pair.orbit));
  for (const belt of record.belts) reachM = Math.max(reachM, belt.outer);
  return reachM;
}
