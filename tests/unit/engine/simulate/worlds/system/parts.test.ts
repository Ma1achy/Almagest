import { expect, it, vi } from 'vitest';
import { placed, systemFrame } from '../../../../../../src/session/star-systems/scene';
import * as sun from '../../../../../../src/session/star-systems/sun';
import * as world from '../../../../../../src/session/star-systems/world';
import * as field from '../../../../../../src/session/star-systems/field';
import * as works from '../../../../../../src/session/star-systems/works';
import * as ring from '../../../../../../src/engine/simulate/worlds/system/ring';
import * as disc from '../../../../../../src/session/star-systems/disc';
import { youngDisc } from '../../../../../../src/engine/simulate/worlds/scene';
import { withLife } from '../../../../../../src/universe/common';
import { sceneFrame } from '../../../../../../src/universe/time/scene-frames';
import { makeSystem } from '../../../../../../src/universe/systems/make';

it('gathers the owners’ sun, planet, moon, ring, field and work parts at the requested moment', () => {
  const system = withLife(makeSystem({ seed: 5, mass: 1, age: 4.6, metals: 0 }), { imagined: 0, peoples: 1 });
  const frame = systemFrame(system, sceneFrame(1), [0, 0, 0]);
  const moment = 123456789012345n;
  const before = placed(system, frame, moment, null, 32);
  const ringed = before.spheres.find(sphere => sphere.ring)!;
  const eye = [...ringed.position] as typeof ringed.position;
  eye[0] += ringed.radiusM * 4;
  const suns = vi.spyOn(sun, 'sunParts');
  const worlds = vi.spyOn(world, 'worldPart');
  const fields = vi.spyOn(field, 'fieldPart');
  const rings = vi.spyOn(ring, 'ringPart');
  const laid = vi.spyOn(works, 'worksPart');
  const scene = placed(system, frame, moment, eye, 32);

  const sunParts = suns.mock.results[0]!.value as typeof scene.spheres;
  expect(scene.spheres.slice(0, sunParts.length)).toEqual(sunParts);
  expect(worlds.mock.calls.some(([, body]) => body.kind === 'planet')).toBe(true);
  expect(worlds.mock.calls.some(([, body]) => body.kind === 'moon')).toBe(true);
  expect(fields).toHaveBeenCalledOnce();
  expect(rings).toHaveBeenCalled();
  expect(laid).toHaveBeenCalledOnce();
  expect(scene.laid ?? []).toEqual(laid.mock.results[0]!.value);
  expect(scene.spheres.find(sphere => sphere.id === ringed.id)?.ring).toEqual(ringed.ring);
  expect(scene.time).toBe(moment);
});

it.each(['needle', 'age-1'] as const)('gathers the owner’s belt or field disc for %s', birth => {
  const system = makeSystem({ seed: 79, mass: 1, age: 4.6, metals: 0, birth });
  const frame = systemFrame(system, sceneFrame(1), [0, 0, 0]);
  const discPart = vi.spyOn(disc, 'discPart');
  const scene = placed(system, frame, 0n, null);

  expect(discPart).toHaveBeenCalledOnce();
  expect(scene.spheres[0]?.birth?.disc).toEqual(youngDisc(birth));
  expect(scene.spheres[0]?.birth).toEqual(discPart.mock.results[0]!.value.birth);
  discPart.mockRestore();
});
