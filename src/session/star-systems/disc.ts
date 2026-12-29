import { isDisc, youngDisc, type Sphere } from '../../engine/simulate/worlds/scene';
import type { Body, StarSystem } from '../../universe/systems/record';
import type { SceneOrbits } from './placement';

const discs = new WeakMap<Body, ReturnType<typeof youngDisc>>();

export function discPart(system: StarSystem, body: Body, orbit: SceneOrbits): Pick<Sphere, 'birth'> {
  if (!isDisc(body.birth)) return {};
  let disc = discs.get(body);
  if (!disc) {
    disc = youngDisc(body.birth);
    discs.set(body, disc);
  }
  const { flip } = orbit;
  return { birth: { disc, axes: [...flip([1, 0, 0]), ...flip([0, 1, 0]), ...flip([0, 0, 1])], since: system.spec.since ? BigInt(system.spec.since) : 0n } };
}
