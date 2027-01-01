import { isDisc, youngDisc, type Sphere } from '../../engine/simulate/worlds/scene';
import { birthRecordFromHostDisc } from '../../kinds/cosmos/birth-disc/from-birth';
import { envelopeTauV, youngStarFlow } from '../../makers/cosmos/jets/pulses';
import type { SystemAtMoment } from '../../universe/births/gives';
import { byName } from '../../core/random/chain';
import { AU, type Body, type StarSystem } from '../../universe/systems/record';
import { orbitAxesInScene, type SceneOrbits } from './placement';
import { outward } from '../../universe/systems/orbits/outward';

const discs = new WeakMap<Body, ReturnType<typeof youngDisc>>();

export function bornDiscs(spheres: Sphere[], birth: SystemAtMoment, system: StarSystem) {
  const flip = outward(system);
  const axes = orbitAxesInScene(flip).flat();
  for (const disc of birth.discs) {
    if (!disc.hasDisc || !disc.alive) continue;
    const host = spheres.find(sphere => sphere.id === disc.hostId);
    if (!host) continue;
    host.birth = { disc: birthRecordFromHostDisc(disc), axes, since: birth.birthMoment };
    if (!disc.jet.active) continue;
    const { lengthAu, lineLuminositySuns, launchSpeedKmPerS } = disc.jet, { centreUnit: _, ...flow } = youngStarFlow({ seed: byName(system.spec.seed, 'part', disc.hostId + ' jet'), axis: flip([0, 0, 1]), lengthAu, lineLuminositySuns, starLuminosityW: disc.totalLuminosityWatts, starTemperatureK: disc.effectiveTemperatureK, envelopeActive: disc.infall.active });
    // source: OURS, the star stands in the middle of its envelope, so half of that lies before its flow
    host.outflow = { ...flow, unitM: AU, speedMs: 1e3 * launchSpeedKmPerS, veiledTauV: envelopeTauV(disc.infall.active) / 2 };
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
