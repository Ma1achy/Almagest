import { systemFrames } from '../engine/body/scene';
import { outward, placed } from '../engine/body/system';
import type { Moment } from '../universe/clock';
import { places } from '../universe/systems/orbit';
import type { FlightSystem } from './flight-systems';

export function overPlanet({ system, frame, planet }: FlightSystem, moment: Moment) {
  const centreM = outward(system)(places(system, moment).get(planet.id)!);
  const scene = placed(system, frame, moment, centreM, undefined, planet.id);
  const ground = systemFrames(scene).solid.find(b => b.frame.id === frame.id + '/' + planet.id)!.ground;
  return { ground, sphere: scene.spheres.find(b => b.id === planet.id)! };
}
