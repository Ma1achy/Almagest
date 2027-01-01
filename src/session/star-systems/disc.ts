import { isDisc, youngDisc, type Sphere } from '../../engine/simulate/worlds/scene';
import { birthRecordFromHostDisc } from '../../kinds/cosmos/birth-disc/from-birth';
import type { SystemAtMoment } from '../../universe/births/gives';
import type { Body, StarSystem } from '../../universe/systems/record';
import { orbitAxesInScene, type SceneOrbits } from './placement';
import { outward } from '../../universe/systems/orbits/outward';

const discs = new WeakMap<Body, ReturnType<typeof youngDisc>>();

export function bornDiscs(spheres: Sphere[], birth: SystemAtMoment, system: StarSystem) {
  const flip = outward(system);
  const axes = orbitAxesInScene(flip).flat();
  for (const disc of birth.discs) {
    if (!disc.hasDisc || !disc.alive) continue;
    const host = spheres.find(sphere => sphere.id === disc.hostId);
    if (host) host.birth = { disc: birthRecordFromHostDisc(disc), axes, since: birth.birthMoment };
  }
}

export function discPart(system: StarSystem, body: Body, orbit: SceneOrbits): Pick<Sphere, 'birth'> {
  if (!isDisc(body.birth)) return {};
  let disc = discs.get(body);
  if (!disc) {
    disc = youngDisc(body.birth);
    discs.set(body, disc);
  }
  return { birth: { disc, axes: orbitAxesInScene(orbit.flip).flat(), since: system.spec.since ? BigInt(system.spec.since) : 0n } };
}
