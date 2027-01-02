import { failed, succeeded } from '../../../core/result';
import type { Answer, Face, PlaceAsked, UniverseAsked } from '../../../universe/address/faces';
import { HOME_SYSTEM_KEY, isMilkyWay, realSkyOver } from '../../../universe/address/home';
import { holds } from '../../../universe/address/place-key';
import { laidSystem } from '../../../universe/systems/laid';
import type { Laid } from './gives';
import { keptAt } from './homes';
import { homeGalaxyNumbers, homeSkyBlend, realNearStars } from './real-sky';
import { MILKY_WAY_SURVEY_DIFFERENCES } from './surveys';

const flagOn = (universe: UniverseAsked, key: string): boolean => (universe.how.systems?.[key] ?? 1) > 0;

export function laidAt(universe: UniverseAsked, asked: PlaceAsked): Answer<Laid> {
  const realSky = realSkyOver(universe);
  const keptOn = flagOn(universe, 'laid-records.keptPlaces');
  const { address } = asked;

  if (realSky) {
    if (isMilkyWay(universe, address)) {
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
      const system = laidSystem('sol');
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
    const kept = keptAt(universe.seed, address);
    if (kept) {
      const { home, summary } = kept, system = home.system();
      return succeeded({
        source: home.source,
        layer: 'kept',
        author: home.author,
        replaces: home.replaces,
        leavesToSeed: home.leavesToSeed,
        numbers: { bodies: system.bodies.length, belts: system.belts.length, seed: system.spec.seed },
        system,
        kept: summary,
      });
    }
  }

  return failed({ kind: 'nothing-there', address, what: 'laid record' });
}

export function laidFace(universe: UniverseAsked): Face<Laid> {
  return { of: async asked => laidAt(universe, asked) };
}
