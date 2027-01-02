import { USUAL_UNIVERSE } from '../../core/random/universe';
import type { Common, Settings } from '../common';
import type { Address } from '../interface';
import { placeKey } from './place-key';
import type { StarPlace } from './star-place';

export const HOME: Address = { level: 10, cell: [273, 448, 247], path: [0] };
export const HOME_GALAXY_KEY = `${HOME.level}/${HOME.cell.join('/')}/${HOME.path[0]}`;
// source: OURS, the list of measured stars holds 8,785 of the Hipparcos catalogue, and the Sun is the next. On level 0 the second number names a list, and list 1 is that catalogue, which only a galaxy with the measured stars holds: no drawn star can have this place
export const HOME_SYSTEM_STAR: StarPlace = [0, 1, 0, 0, 8785];
export const HOME_SYSTEM_KEY = placeKey({ galaxy: HOME_GALAXY_KEY, star: HOME_SYSTEM_STAR });
export const isHomeStar = (place: StarPlace | undefined): boolean => !!place && place.every((v, i) => v === HOME_SYSTEM_STAR[i]);

export const REAL_SKY = 'laid-records.realSky';
// source: the owner, 2 January 2027, the universe one opens first holds the Solar System and the Milky Way
export const FIRST_LAWS: Settings = { systems: { [REAL_SKY]: 1 } };
export function realSkyOver({ seed, how }: { readonly seed: number; readonly how: Common }): boolean {
  const set = how.systems?.[REAL_SKY] ?? 0;
  return set >= 2 || set >= 1 && seed === USUAL_UNIVERSE;
}
export const isMilkyWay = (universe: { readonly seed: number; readonly how: Common }, galaxy: string): boolean => galaxy === HOME_GALAXY_KEY && realSkyOver(universe);
