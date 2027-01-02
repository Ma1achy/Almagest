import { expect, it } from 'vitest';
import { add } from '../../../../../src/core/math/vec';
import { positionAt, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../../src/core/result';
import { drawDebris } from '../../../../../src/engine/render/births/debris';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { cometActivity } from '../../../../../src/makers/cosmos/small-bodies/comet';
import { roundHost } from '../../../../../src/makers/cosmos/small-bodies/moving';
import bodies from '../../../../../src/makers/cosmos/small-bodies/plug';
import { facesFor } from '../../../../../src/session/plug/faces';
import reader from '../../../../../src/session/star-systems/plug';
import { orbitAxesInScene, orbitFrame, systemFrame } from '../../../../../src/session/star-systems/placement';
import { outward } from '../../../../../src/universe/systems/orbits/outward';
import { placed } from '../../../../../src/session/star-systems/scene';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { AU } from '../../../../../src/universe/systems/record';
import { valueOf } from '../../../names/value';

it('marks a resolved ice piece at its address and draws the solved direction of a comet tail', async () => {
  const address = placeKey({ galaxy: '10/297/449/222/0', star: [14, 11265, 1, 0, 2] });
  const system = makeSystem({ seed: 17, mass: 1, age: 4.6, metals: 0.05 });
  const take = facesFor([bodies, {
    id: 'ages', name: 'Ages', ticket: 'ages', gives: { ages: { open: async () => ({ of: async ({ moment }) => succeeded({
      phase: 'living', stage: 'main sequence', ageGyr: system.spec.age, born: 0n, changes: [],
      system: { system, moment, ageGyr: system.spec.age, tracks: new Map(), water: { innerAu: 0, outerAu: 0 }, gone: new Map() },
    }) }) } },
  }], { seed: 1, how: NONE })(reader);
  const debris = valueOf(await valueOf(await take('small-bodies')).of({ address, moment: 0n }));
  const ring = valueOf(debris.piece('A3', 5000));
  const ringM = roundHost(system, ring.hostId, 0n)(ring.orbit, 0).posM;
  const eyeM = add(ringM, [0, 0, 2 * ring.small.radiusM]);
  const frame = systemFrame(system, universeFrame(), [0, 0, 0], address);
  const orbits = orbitFrame(frame, orbitAxesInScene(outward(system)));
  const scene = placed(system, frame, 0n, null, undefined, undefined, { focalPx: 1, before: [], all: true });
  const out = new FlatScene(), faults: unknown[] = [];
  out.owners = new Map();
  drawDebris(out, scene, orbits, positionAt(orbits, eyeM), 100, debris, fault => faults.push(fault));
  expect(out.owners.get(out.marks)).toContain(ring.address);
  expect(faults).toEqual([]);

  const comet = debris.comets[0]!, state = valueOf(debris.comet(comet));
  const active = cometActivity({ ...state, fromStarM: [AU, 0, 0] });
  const nucleus = scene.spheres.find(sphere => sphere.id === comet)!;
  const tail = new FlatScene();
  tail.owners = new Map();
  drawDebris(tail, scene, orbits, positionAt(frame, nucleus.position), 100, { ...debris, activity: () => succeeded(active) }, fault => faults.push(fault));
  expect(tail.owners.get(tail.lines)).toContain(state.address);
  expect(faults).toEqual([]);
});
