import { MAX_SCATTER_ENERGY, type SoundEventKind } from '../events';
import type { Making } from '../making';
import { heardEvents } from '../schedule';
import { drawFour } from '../time';
import { STANDARD_GRAVITY_MS2 } from '../wave/power';

// source: Newton's restitution law. Rebound flights last 2 e v / g, their total time is the geometric sum.
// source: PRIOR: at most twelve contacts per stone. Once flight falls below one sample successive blows coincide.
const MAX_CONTACTS = 12;
export function* impacts(m: Making, kind: SoundEventKind, ringS: number) {
  const { speedMs = 1, restitution = 0, gravityMs2 = STANDARD_GRAVITY_MS2, strikerKg = 0.1, strikerRadiusM = 0.02, dropSpread = 0 } = m.numbers;
  const rebound = gravityMs2 > 0 ? restitution : 0;
  const maxEnergy = m.events?.maxEnergyOverMean ?? MAX_SCATTER_ENERGY;
  const flightsS = rebound ? 2 * speedMs * Math.sqrt(maxEnergy * (1 + dropSpread)) * rebound / (gravityMs2 * (1 - rebound)) : 0;
  for (const { event, startsAt } of heardEvents(m, kind, ringS + flightsS + MAX_CONTACTS / m.sampleRateHz)) {
    // source: PRIOR: diameter spread around the record's drop. Mass scales with volume and terminal speed with the square root of radius at constant drag.
    const scale = 1 + dropSpread * (2 * drawFour(event.seed, 'sound.drop-size', 0n)[0] - 1);
    const massKg = strikerKg * scale ** 3, radiusM = strikerRadiusM * scale;
    let speed = speedMs * Math.sqrt(event.energyOverMean * scale), offset = startsAt;
    for (let contact = 0; contact < MAX_CONTACTS && speed > 0 && offset < m.out.length; contact++) {
      yield { startsAt: offset, seed: event.seed, speed, massKg, radiusM, contact };
      if (!rebound) break;
      speed *= rebound;
      const flight = Math.round(2 * speed * m.sampleRateHz / gravityMs2);
      if (flight < 1) break;
      offset += flight;
    }
  }
}
