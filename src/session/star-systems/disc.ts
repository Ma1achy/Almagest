import { isDisc, youngDisc, type Sphere } from '../../engine/simulate/worlds/scene';
import { birthRecordFromHostDisc } from '../../kinds/cosmos/birth-disc/from-birth';
import { envelopeTauV, rooted, WITHIN_300_AU, youngStarFlow } from '../../makers/cosmos/jets/pulses';
import type { SystemAtMoment } from '../../universe/births/gives';
import { byName } from '../../core/random/chain';
import { AU, type Body, type StarSystem, type Vector3 } from '../../universe/systems/record';
import { orbitAxesInScene, type SceneOrbits } from './placement';
import { outward } from '../../universe/systems/orbits/outward';
import { jetLengthAu, jetSpeedKmPerS } from '../../universe/births/infall';
import { solarLuminosityW } from '../../core/physics/constants';

const discs = new WeakMap<Body, ReturnType<typeof youngDisc>>();

function flowOf(system: StarSystem, star: Pick<Body, 'id' | 'mass' | 'radius'>, { disc, axes }: NonNullable<Sphere['birth']>, ageMyr: number): Pick<Sphere, 'outflow'> {
  if (typeof disc === 'string' || !disc.jet) return {};
  const { within300AuSuns, rootAu, speedKmPerS = jetSpeedKmPerS(star.mass, star.radius), lengthAu = jetLengthAu(speedKmPerS, ageMyr) } = disc.jet, envelopeActive = disc.kind === 'young' || disc.kind === 'infall';
  const { centreUnit: _, ...flow } = youngStarFlow({ seed: byName(system.spec.seed, 'part', star.id + ' jet'), axis: axes.slice(6, 9) as Vector3, lengthAu, lineLuminositySuns: within300AuSuns / WITHIN_300_AU, starLuminosityW: disc.lum * solarLuminosityW, starTemperatureK: disc.teff, envelopeActive });
  // source: OURS, the star stands in the middle of its envelope, so half of that lies before its flow
  return { outflow: { ...rooted({ ...flow, unitM: AU }, rootAu), speedMs: 1e3 * speedKmPerS, veiledTauV: envelopeTauV(envelopeActive) / 2 } };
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
