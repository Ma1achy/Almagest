import { EDDINGTON_W_PER_MSUN } from '../../../core/physics/light/stellar';
import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { poleOf } from '../../../universe/systems/orbits/orbit';
import { ownSeed, periodOf, SUN_KG, type Body, type StarSystem } from '../../../universe/systems/record';
import { discOf } from '../../../universe/systems/stars/feeding/hole-disc';
import { feedsOf } from '../../../universe/systems/stars/feeding/record';
import { seconds, type Moment } from '../../../universe/time/clock';
import type { Hole } from '../discs/gives';

export const stellarHole = (body: Body) => body.make === 'hole' || body.gone?.kind === 'black hole';

export function stellarDisc(system: StarSystem, body: Body) {
  if (body.fed) return discOf(body.fed.disc ?? 'thin', body.mass / SUN_KG, body.fed.eddington, system.spec.seed % 65536);
}

export function stellarLight(system: StarSystem, body: Body, moment: Moment, disc: ReturnType<typeof stellarDisc>): Answer<Hole> {
  const massSun = body.mass / SUN_KG;
  let donorPowerErgS = 0;
  for (const donor of system.bodies) {
    if (donor.feeds?.to !== body.id) continue;
    const pair = system.pairs.find(pair => pair.members.includes(body.id) && pair.members.includes(donor.id));
    if (!pair) return failed({ kind: 'part-not-in-yet', what: 'the feeding orbit of ' + donor.id });
    const flow = feedsOf(body, donor, periodOf(system, pair.id), ownSeed(system, body), seconds(moment), moment);
    if (flow.point === undefined) return failed({ kind: 'part-not-in-yet', what: 'power from ' + donor.id });
    donorPowerErgS += flow.point;
  }
  // source: stars/remnant.ts gives the Schwarzschild horizon, stars/feeding/record.ts gives donor light in erg/s.
  const eddington = disc ? disc.eddington : donorPowerErgS * 1e-7 / (massSun * EDDINGTON_W_PER_MSUN);
  return succeeded({ massSun, eddington, spin: disc ? disc.spin : 0, axis: poleOf(system, body),
    jetPowerW: 0, jetLengthKpc: 0, torusCover: 0 });
}
