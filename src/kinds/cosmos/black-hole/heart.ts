import { solarMassKg } from '../../../core/physics/constants';
import { failed, succeeded } from '../../../core/result';
import { feedingPast, type PastOf } from '../../../makers/cosmos/holes/past';
import { lobesOf } from '../../../makers/cosmos/holes/lobes';
import { drawnSeed } from '../../../universe/address';
import type { Answer, Face, PlaceAsked, UniverseAsked } from '../../../universe/address/faces';
import { placeKey } from '../../../universe/address/place-key';
import type { AgeState } from '../../../universe/ages/face';
import { gravityRadius } from '../../../universe/systems/stars/hole';
import { discOf } from '../../../universe/systems/stars/feeding/hole-disc';
import type { Holes } from './gives';
import { ringOf } from './ring';

// source: address/index.ts, loose level-zero words all have y = 0. Use the next branch for the galaxy centre.
export const heartAddress = (galaxy: string) => placeKey({ galaxy, star: [0, 3, 1, 0, 0] });
export async function heartAt(ages: Face<AgeState>, asked: PlaceAsked, universe: UniverseAsked, pastOf: PastOf): Promise<Answer<Holes>> {
  const past = await feedingPast(ages, asked, universe, pastOf);
  if (!past.ok) return past;
  const { record: { galaxy, axis, address }, history } = past.value;
  const now = history.at(-1)!;
  const { massSun, eddington, discState, spin, torusCover, jetPowerW } = now;
  const massKg = massSun * solarMassKg, gravityRadiusM = gravityRadius(massKg);
  if (!(galaxy.hi >= 0 && galaxy.h2 >= 0 && galaxy.gasScale > 0 && Number.isFinite(galaxy.hi + galaxy.h2 + galaxy.gasScale))) {
    return failed({ kind: 'outside-law', law: 'galaxy-evolution', says: 'Jet expansion needs nonnegative gas masses and a positive gas scale.' });
  }
  const lobes = lobesOf(history, axis, gravityRadiusM, galaxy.hi + galaxy.h2, galaxy.gasScale);
  const disc = { ...discOf(discState, massSun, eddington, drawnSeed(universe.seed, address)), spin };
  const light = { massSun, axis, spin, eddington, torusCover, jetPowerW, jetLengthKpc: lobes.lengthKpc };
  return succeeded({ holes: [{
    address: heartAddress(asked.address), kind: 'nucleus', massKg, gravityRadiusM, eddingtonRatio: eddington,
    light, history, disc, discState, lobes, ring: ringOf(spin, gravityRadiusM),
  }] });
}
