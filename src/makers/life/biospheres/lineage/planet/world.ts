import { stellarTrack } from '../../../../../universe/ages/stellar-track';
import type { LineageWorld, WorldChange } from './setting';

const sunlike = (ageGyr: number) => stellarTrack(1, 0, ageGyr).luminositySuns;

export function usualWorld(seed: number, over: Partial<LineageWorld> = {}, changes: readonly WorldChange[] = []): LineageWorld {
  const ageGyr = over.ageGyr ?? 4.5;
  return {
    seed, ageGyr, radiusM: 6.371e6, gravityMS2: 9.81, pressurePa: 101325, starTempK: 5772, fluxEarth: 1, luminosity: sunlike,
    albedo: 0.3, greenhouseK: 33, seaShare: 0.7, oxygenShare: 0.21, changes, ...over,
  };
}
