import { expect, it, vi } from 'vitest';
import { BareSteer } from '../../../../src/app/flight/steer';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { gait } from '../../../../src/engine/simulate/solid/visitor';
import type { Sphere } from '../../../../src/engine/simulate/worlds/scene';
import { BareTravel } from '../../../../src/session/flight/travel';
import { footing } from '../../../../src/ui/flight/walk';
import { formSystem } from '../../../../src/universe/systems/make';
import { flightFrames } from '../../../../src/universe/time/scene-frames';
import { sessionFor } from '../../engine/render/frame/session';

it('uses the same gravity for the pace control and footing on a small world', () => {
  const session = sessionFor(1, defaultCamera(320, 240));
  const travel = session.travel = new BareTravel(session, 1, flightFrames(1));
  const system = formSystem({ seed: 1, mass: 1, age: 4.5, metals: 0 }), body = system.bodies[0]!;
  const ground = session.flightFrames().scene;
  travel.stars.focus.system = system;
  travel.stars.focus.frame = ground;
  const sphere: Sphere = {
    id: body.id, radiusM: 500_000, position: [0, 0, 0], temperatureK: 200,
    land: { seed: 1, gravity: .46, oldestGyr: 1 },
  };
  vi.spyOn(travel, 'grounded', 'get').mockReturnValue([body]);
  vi.spyOn(travel, 'sphere').mockReturnValue(sphere);
  vi.spyOn(travel, 'ground').mockReturnValue(ground);
  vi.spyOn(travel, 'heightM').mockReturnValue(0);
  vi.spyOn(travel, 'place').mockReturnValue({ at: [0, sphere.radiusM + 2, 0], rows: [], frame: ground });

  const steer = new BareSteer(session);
  steer.walking = true;
  const gravity = () => footing(sphere, () => 0, () => 0, () => 0).gravity;
  expect(gravity()).toBeCloseTo(.46);
  expect(steer.pace.speedMs()).toBe(gait(gravity()).walk);
  sphere.gravity = 6.9;
  expect(gravity()).toBe(6.9);
  expect(steer.pace.speedMs()).toBe(gait(gravity()).walk);
});
