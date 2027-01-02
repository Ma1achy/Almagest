import { failed, succeeded, type Result } from '../../../../core/result';
import { seconds, type Moment } from '../../../time/clock';
import { orbitAxes } from '../../orbits/orbit';
import { bodyOf, ownSeed, periodOf, type StarSystem } from '../../record';
import { feedingState, feedsOf } from './record';
import { lastNova, nextNova, novaShell, shellRadius, type Nova } from '../nova';

export interface FeedingReading {
  readonly giver: string;
  readonly eater: string;
  readonly kind: 'white dwarf' | 'neutron star' | 'black hole';
  readonly periodS: number;
  readonly rateKgS: number;
  readonly throughKgS: number;
  readonly disc: ReturnType<typeof feedingState>['kind'];
  readonly nova: {
    readonly previous: Nova | null;
    readonly next: Nova | null;
    readonly shell: { readonly ageYears: number; readonly speedMS: number; readonly radiusM: number; readonly powerW: number } | null;
  } | null;
}

type FeedingFault =
  | { readonly kind: 'missing-eater'; readonly giver: string; readonly eater: string }
  | { readonly kind: 'missing-orbit'; readonly giver: string; readonly eater: string };

export function feedingReadings(system: StarSystem, moment: Moment, since: Moment): Result<readonly FeedingReading[], FeedingFault> {
  const readings: FeedingReading[] = [];
  for (const giver of system.bodies) {
    if (giver.kind !== 'star' || !giver.feeds) continue;
    const { to, rate: rateKgS } = giver.feeds;
    const eater = bodyOf(system, to);
    if (!eater) return failed({ kind: 'missing-eater', giver: giver.id, eater: to });
    const pair = system.pairs.find(one => one.members.includes(giver.id) && one.members.includes(eater.id));
    if (!pair) return failed({ kind: 'missing-orbit', giver: giver.id, eater: eater.id });
    const periodS = periodOf(system, pair.id);
    const seed = ownSeed(system, eater);
    const feeds = feedsOf(eater, giver, periodS, seed, seconds(moment), moment, since);
    const disc = feedingState(feeds);
    let nova: FeedingReading['nova'] = null;
    if (feeds.eater.kind === 'white dwarf') {
      const shell = novaShell(rateKgS, seed, orbitAxes(system, pair.about, pair.orbit).flat(), moment);
      nova = {
        previous: lastNova(rateKgS, seed, moment),
        next: nextNova(rateKgS, seed, moment),
        shell: shell && { ageYears: shell.years, speedMS: shell.speed, radiusM: shellRadius(shell), powerW: shell.power },
      };
    }
    readings.push({ giver: giver.id, eater: eater.id, kind: feeds.eater.kind, periodS, rateKgS, throughKgS: disc.rate / 1000, disc: disc.kind, nova });
  }
  return succeeded(readings);
}
