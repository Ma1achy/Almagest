import { USUAL_UNIVERSE } from '../../../core/random/universe';
import { failed, succeeded } from '../../../core/result';
import type { Answer, Face, PlaceAsked, UniverseAsked } from '../../../universe/address/faces';
import { holds } from '../../../universe/address/place-key';
import type { Laid } from './gives';
import { hiddenFindAt } from './finds';
import { keptAtAddress } from './kept';
import { HOME_GALAXY_KEY, HOME_SYSTEM_KEY, homeGalaxyNumbers, homeSkyBlend, realNearStars, solarSystemRecord } from './real-sky';
import { MILKY_WAY_SURVEY_DIFFERENCES } from './surveys';

const flagOn = (universe: UniverseAsked, key: string): boolean => (universe.how.systems?.[key] ?? 1) > 0;

export function laidAt(universe: UniverseAsked, asked: PlaceAsked): Answer<Laid> {
  const realSky = flagOn(universe, 'laid-records.realSky');
  const keptOn = flagOn(universe, 'laid-records.keptPlaces');
  const { address } = asked;

  if (realSky && universe.seed === USUAL_UNIVERSE) {
    if (address === HOME_GALAXY_KEY) {
      return succeeded({
        source: 'Hipparcos (ESA SP-1200) & Bland-Hawthorn & Gerhard 2016',
        layer: 'real-sky',
        author: 'surveys',
        replaces: ['solar-neighbourhood-stars', 'milky-way-structure'],
        leavesToSeed: ['faint-stars-beyond-V6.5', 'distant-arms', 'outer-galaxies'],
        numbers: homeGalaxyNumbers(),
        nearStars: realNearStars(),
        skyBlend: homeSkyBlend(),
        surveys: MILKY_WAY_SURVEY_DIFFERENCES,
      });
    }
    if (address === HOME_SYSTEM_KEY || holds(HOME_SYSTEM_KEY, address)) {
      const system = solarSystemRecord();
      return succeeded({
        source: 'Standish JPL Keplerian elements (J2000) & Hipparcos (ESA SP-1200)',
        layer: 'home',
        author: 'surveys',
        replaces: ['system-bodies', 'system-belts', 'solar-neighbourhood-stars'],
        leavesToSeed: ['faint-stars-beyond-V6.5', 'ground-micro-relief', 'weather'],
        numbers: {
          bodies: system.bodies.length,
          belts: system.belts.length,
          hipparcosCount: realNearStars().length,
          completeVMag: homeSkyBlend().completeVMag,
        },
        system,
        nearStars: realNearStars(),
        skyBlend: homeSkyBlend(),
        surveys: MILKY_WAY_SURVEY_DIFFERENCES,
      });
    }
  }

  if (keptOn) {
    const kept = keptAtAddress(address);
    if (kept) {
      return succeeded({
        source: kept.source,
        layer: 'kept',
        author: kept.author,
        replaces: kept.replaces,
        leavesToSeed: kept.leavesToSeed,
        numbers: { bodies: kept.system.bodies.length, belts: kept.system.belts.length, seed: kept.system.spec.seed },
        system: kept.system,
        kept: kept.summary,
      });
    }
  }

  const find = hiddenFindAt(universe.seed, address);
  if (find) return succeeded(find);

  return failed({ kind: 'nothing-there', address, what: 'laid record' });
}

export function laidFace(universe: UniverseAsked): Face<Laid> {
  return { of: async asked => laidAt(universe, asked) };
}
