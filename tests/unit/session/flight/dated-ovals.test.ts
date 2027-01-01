import { expect, it, vi } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { dot, scale, unit } from '../../../../src/core/math/vec';
import { sceneFrame } from '../../../../src/universe/time/scene-frames';
import { placeKey } from '../../../../src/universe/address/place-key';
import type { Face } from '../../../../src/universe/address/faces';
import { makeSystem } from '../../../../src/universe/systems/make';
import { turnOf } from '../../../../src/universe/systems/orbits/orbit';
import { steps } from '../../../../src/universe/time/clock';
import { NONE } from '../../../../src/universe/common';
import { solveBodyEnvironment, type BodyEnvironment } from '../../../../src/makers/cosmos/magnetism/face';
import { facesFor } from '../../../../src/session/plug/faces';
import plug from '../../../../src/session/star-systems/plug';
import { datedScene, SystemScenes, type SystemDate } from '../../../../src/session/star-systems/births/dated';
import { DatedOvals, magnetismAt } from '../../../../src/session/star-systems/ovals';
import { sceneOrbits } from '../../../../src/session/star-systems/placement';
import { valueOf } from '../../names/value';

it('draws the addressed world oval only from the settled face at the picture date', async () => {
  const system = makeSystem({ seed: 5, mass: 1, age: 4.6, metals: 0, stars: 1 });
  const moment = steps(43200);
  // source: the first two worlds of this star turn slowly under a lid that holds their heat, as Venus does, and have no field
  const planet = system.bodies.find(body => {
    if (body.kind !== 'planet' || !(body.air > 0)) return false;
    const solved = valueOf(solveBodyEnvironment(system, body.id, moment));
    return solved.kind === 'world' && solved.oval.kind === 'global-oval';
  })!;
  const systemPlace = { galaxy: '10/297/449/222/0', star: [14, 11265, 1, 0, 2] } as const;
  const address = placeKey(systemPlace);
  const of = vi.fn<Face<BodyEnvironment>['of']>(async ({ moment }) => {
    const environment = valueOf(solveBodyEnvironment(system, planet.id, moment));
    if (environment.kind !== 'world' || environment.oval.kind !== 'global-oval') throw new Error('Expected a global oval');
    const radialVelocityMs: [number, number, number] = [0, 0, environment.wind.speedKmS * 1000];
    return succeeded({ ...environment, wind: { ...environment.wind, radialVelocityMs } });
  });
  const take = facesFor([plug, {
    id: 'magnetism', name: 'Magnetism', ticket: 'magnetism', gives: { magnetism: { open: async () => ({ of }) } },
  }], { seed: 1, how: NONE })(plug);
  const read = vi.fn((asked: Parameters<typeof magnetismAt>[1]) => magnetismAt(take, asked));
  const ovals = new DatedOvals(read, () => {});
  const frame = new SystemScenes().frame(system, sceneFrame(1), [0, 0, 0], address);
  const date: SystemDate = {
    system, moment, ageGyr: 4.6, born: 0n, phase: 'living', stage: 'main sequence', tracks: new Map(), water: { innerAu: 0, outerAu: 0 }, gone: new Map(),
  };
  const eye = sceneOrbits(system, moment).positionM(planet.id);
  const view = (focalPx: number) => datedScene(date, frame, eye, focalPx, system, ovals.in(address, moment))
    .spheres.find(sphere => sphere.id === planet.id)?.aurora;
  expect(view(640)).toBeUndefined();
  const asked = { address: placeKey({ ...systemPlace, body: planet.id }), moment };
  expect(read).toHaveBeenCalledWith(asked);
  await Promise.all(read.mock.results.map(result => result.value));
  const environment = valueOf<BodyEnvironment>(await of.mock.results[0]!.value);
  if (environment.kind !== 'world' || environment.oval.kind !== 'global-oval') throw new Error('Expected the solved oval');
  const drawn = view(640);
  expect(drawn).toMatchObject({ globe: { own: { flux: environment.oval.energyFluxMwM2, colat: environment.oval.centerColatitudeDeg } } });
  if (!drawn || !('globe' in drawn) || typeof drawn.globe !== 'object') throw new Error('Expected the drawn globe');
  const orbit = sceneOrbits(system, moment);
  const direction = orbit.flip(unit(scale(environment.wind.radialVelocityMs, -1)));
  const expected = orbit.basisInScene(turnOf(system, planet, moment)).map(axis => dot(axis, direction));
  for (const [i, component] of drawn.globe.star.entries()) expect(component).toBeCloseTo(expected[i]!);
  expect(of).toHaveBeenCalledWith(asked);
});
