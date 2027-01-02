import { GALAXY_SHAPE_TAGS } from '../../universe/catalogue/search';
import { coldGasShare } from '../../universe/census/gas';
import type { Galaxy } from '../../universe/census/galaxy';
import type { Reading } from '../../session/inquiry/gives';

type CensusReadings = Pick<Galaxy, 'halo' | 'stars' | 'age' | 'sfr' | 'hi' | 'h2' | 'arms' | 'pitch' | 'bar' | 'barLength' | 'bulge'>;

export function galaxyNumbers(galaxy: CensusReadings): Reading[] {
  const gas = galaxy.hi + galaxy.h2;
  return [
    { what: 'Halo mass', value: galaxy.halo, unit: 'solar masses' },
    { what: 'Stellar mass', value: galaxy.stars, unit: 'solar masses' },
    { what: 'Mean stellar age', value: galaxy.age, unit: 'Gyr' },
    { what: 'Star formation', value: galaxy.sfr, unit: 'solar masses/year' },
    { what: 'Atomic gas mass', value: galaxy.hi, unit: 'solar masses' },
    { what: 'Molecular gas mass', value: galaxy.h2, unit: 'solar masses' },
    { what: 'Cold gas share', value: coldGasShare(galaxy.stars, gas), unit: 'fraction' },
    { what: 'Spiral arms', value: galaxy.arms, unit: 'count' },
    { what: 'Arm pitch', value: galaxy.pitch, unit: 'degrees' },
    { what: 'Bar strength', value: galaxy.bar, unit: 'fraction' },
    { what: 'Bar length', value: galaxy.barLength, unit: 'kpc' },
    { what: 'Bulge share', value: galaxy.bulge, unit: 'fraction' },
  ].filter(reading => Number.isFinite(reading.value));
}

export function galaxyTags(galaxy: Pick<Galaxy, 'arms' | 'bar' | 'bulge' | 'hi' | 'h2' | 'sfr'>, kind: string): string[] {
  return [...new Set(['galaxy', kind, ...Object.keys(GALAXY_SHAPE_TAGS).filter(tag => GALAXY_SHAPE_TAGS[tag]!(galaxy))])];
}
