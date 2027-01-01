import { isDisc, youngDisc, type Sphere, type YoungDisc } from '../../engine/simulate/worlds/scene';
import { beltsAbout, birthRecordFromHostDisc } from '../../kinds/cosmos/birth-disc/from-birth';
import { envelopeTauV, rooted, WITHIN_300_AU, youngStarFlow } from '../../makers/cosmos/jets/pulses';
import type { SystemAtMoment } from '../../universe/births/gives';
import { byName } from '../../core/random/chain';
import { AU, type Body, type StarSystem, type Vector3 } from '../../universe/systems/record';
import { orbitAxesInScene, type SceneOrbits } from './placement';
import type { EvolvedBelt } from '../../universe/births/types';
import { outward } from '../../universe/systems/orbits/outward';
import { jetLengthAu, jetSpeedKmPerS } from '../../universe/births/infall';
import { solarLuminosityW } from '../../core/physics/constants';

const discs = new WeakMap<Body, YoungDisc>();

function flowOf(system: StarSystem, star: Pick<Body, 'id' | 'mass' | 'radius'>, { disc, axes }: NonNullable<Sphere['birth']>, ageMyr: number): Pick<Sphere, 'outflow'> {
  if (!('jet' in disc) || !disc.jet) return {};
  const { within300AuSuns, rootAu, speedKmPerS = jetSpeedKmPerS(star.mass, star.radius), lengthAu = jetLengthAu(speedKmPerS, ageMyr) } = disc.jet, envelopeActive = disc.kind === 'young' || disc.kind === 'infall';
  const { centreUnit: _, ...flow } = youngStarFlow({ seed: byName(system.spec.seed, 'part', star.id + ' jet'), axis: axes.slice(6, 9) as Vector3, lengthAu, lineLuminositySuns: within300AuSuns / WITHIN_300_AU, starLuminosityW: disc.lum * solarLuminosityW, starTemperatureK: disc.teff, envelopeActive });
  // source: OURS, the star stands in the middle of its envelope, so half of that lies before its flow
  return { outflow: { ...rooted({ ...flow, unitM: AU }, rootAu), speedMs: 1e3 * speedKmPerS, veiledTauV: envelopeTauV(envelopeActive) / 2 } };
}

/** The dust that grinds off the belts of a system whose discs are gone. */
export function beltDust(spheres: Sphere[], system: StarSystem, evolved: readonly EvolvedBelt[]) {
  const axes = orbitAxesInScene(outward(system)).flat();
  for (const star of system.bodies) {
    if (star.kind !== 'star' || star.birth) continue;
    const host = spheres.find(sphere => sphere.id === star.id), belts = host && !host.birth ? beltsAbout(star, evolved) : null;
    if (belts) host!.birth = { disc: belts, axes, since: 0n };
  }
}

export function bornDiscs(spheres: Sphere[], birth: SystemAtMoment, system: StarSystem) {
  const axes = orbitAxesInScene(outward(system)).flat();
  for (const disc of birth.discs) {
    if (!disc.hasDisc || !disc.alive) continue;
    const host = spheres.find(sphere => sphere.id === disc.hostId);
    if (!host) continue;
    host.birth = { disc: birthRecordFromHostDisc(disc), axes, since: birth.birthMoment };
    Object.assign(host, flowOf(system, { id: disc.hostId, mass: disc.hostMassKg, radius: host.radiusM }, host.birth, disc.ageMyr));
  }
}

export function discPart(system: StarSystem, body: Body, orbit: SceneOrbits): Pick<Sphere, 'birth' | 'outflow'> {
  if (!isDisc(body.birth)) return {};
  let disc = discs.get(body);
  if (!disc) {
    disc = youngDisc(body.birth);
    discs.set(body, disc);
  }
  const birth = { disc, axes: orbitAxesInScene(orbit.flip).flat(), since: system.spec.since ? BigInt(system.spec.since) : 0n };
  return { birth, ...flowOf(system, body, birth, 1e3 * system.spec.age) };
}
