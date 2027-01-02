import { USUAL_UNIVERSE } from '../../../core/random/universe';
import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault } from '../../../universe/address/faces';
import type { Common } from '../../../universe/common';
import type { Moment } from '../../../universe/time/clock';
import { HOME_GALAXY_KEY, HOME_SYSTEM_KEY, realSkyOver } from '../../../universe/address/home';
import { laidAt } from './face';
import { HOMES, keptPlaces } from './homes';
import { homeSkyBlend, realNearStars } from './real-sky';
import { MILKY_WAY_SURVEY_DIFFERENCES } from './surveys';

export type LaidVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };
export interface LaidVerbAsk {
  readonly args: readonly string[];
  readonly seed: number;
  readonly how: Common;
  readonly moment: Moment;
  readonly address: string | null;
}

export async function laidVerb(ask: LaidVerbAsk): Promise<Result<unknown, LaidVerbFault>> {
  const [action = 'status', first, second] = ask.args;
  const target = first ?? ask.address ?? HOME_GALAXY_KEY;
  const universe = { seed: ask.seed, how: ask.how };

  switch (action) {
    case 'status': {
      const realSkyOn = realSkyOver(universe);
      const keptOn = (ask.how.systems?.['laid-records.keptPlaces'] ?? 1) > 0;
      const blend = homeSkyBlend();
      return succeeded({
        seed: ask.seed,
        usualUniverse: ask.seed === USUAL_UNIVERSE,
        realSky: realSkyOn ? 'on' : 'off',
        keptPlaces: keptOn ? 'on' : 'off',
        homeGalaxy: HOME_GALAXY_KEY,
        homeSystem: HOME_SYSTEM_KEY,
        hipparcosCount: blend.catalogueCount,
        completeVMag: blend.completeVMag,
        reachKpc: blend.reachKpc,
        keptCount: keptPlaces(ask.seed).length,
      });
    }
    case 'at':
    case 'why': {
      const found = laidAt(universe, { address: target, moment: ask.moment });
      if (!found.ok) {
        return succeeded({
          address: target,
          layer: 'seed',
          replaces: [],
          leavesToSeed: ['everything'],
          why: 'No laid record stands at this address for this seed and settings.',
        });
      }
      return succeeded({
        address: target,
        layer: found.value.layer,
        source: found.value.source,
        author: found.value.author,
        replaces: found.value.replaces ?? [],
        leavesToSeed: found.value.leavesToSeed ?? [],
        why: found.value.kept
          ? `${found.value.kept.name} is laid here: its home is drawn from the universe's seed and its own name.`
          : 'The real sky is laid over this address by the setting laid-records.realSky.',
        numbers: found.value.numbers,
        bodies: found.value.system?.bodies.length ?? 0,
      });
    }
    case 'sky': {
      const distanceKpc = first !== undefined ? Number(first) : 0.05;
      const lum1e6 = second !== undefined ? Number(second) : 1e-6;
      if (!Number.isFinite(distanceKpc) || distanceKpc < 0 || !Number.isFinite(lum1e6) || lum1e6 <= 0) {
        return failed({ kind: 'usage', say: 'Use laid sky [distanceKpc>=0] [lum1e6LsunR>0]' });
      }
      const blend = homeSkyBlend();
      const stars = realNearStars();
      const catShare = blend.catalogueShareAt(distanceKpc, 0, lum1e6);
      const procShare = blend.proceduralShareAt(distanceKpc, 0, lum1e6);
      return succeeded({
        homeGalaxy: HOME_GALAXY_KEY,
        homeSystem: HOME_SYSTEM_KEY,
        catalogueCount: stars.length,
        completeVMag: blend.completeVMag,
        reachKpc: blend.reachKpc,
        sampleAt: { distanceKpc, lum1e6LsunR: lum1e6, catalogueShare: catShare, proceduralShare: procShare, sum: catShare + procShare },
        brightest: [...stars].sort((a, b) => a.visualMag - b.visualMag).slice(0, 5).map(s => ({
          distancePc: Number(s.distancePc.toFixed(2)),
          visualMag: Number(s.visualMag.toFixed(2)),
          extinctionV: Number(s.extinctionV.toFixed(3)),
          source: s.source,
        })),
      });
    }
    case 'kept': {
      const places = keptPlaces(ask.seed);
      if (first) {
        const match = places.find(place => place.id === first || place.address === first);
        if (!match) return failed({ kind: 'nothing-there', address: first, what: 'kept place' });
        return succeeded(match);
      }
      return succeeded({ count: places.length, places });
    }
    case 'surveys':
      return succeeded({ count: MILKY_WAY_SURVEY_DIFFERENCES.length, differences: MILKY_WAY_SURVEY_DIFFERENCES });
    case 'check': {
      const blend = homeSkyBlend();
      const sum = blend.catalogueShareAt(0.1, 0, 1e-5) + blend.proceduralShareAt(0.1, 0, 1e-5);
      const off = laidAt({ seed: USUAL_UNIVERSE, how: { ...ask.how, systems: { ...ask.how.systems, 'laid-records.realSky': 0, 'laid-records.keptPlaces': 0 } } }, { address: HOME_GALAXY_KEY, moment: ask.moment });
      const homes = new Set(keptPlaces(ask.seed).map(p => p.address)).size === HOMES.length;
      const ok = homes && blend.catalogueCount === 8785 && Math.abs(sum - 1) < 1e-12 && !off.ok;
      return succeeded({ ok, catalogueCount: blend.catalogueCount, handoverSum: sum, offIsSeedOnly: !off.ok, keptCount: keptPlaces(ask.seed).length });
    }
    default:
      return failed({ kind: 'usage', say: 'Use laid status|at|sky|kept|surveys|why|check [address]' });
  }
}
