import { BoundedMap } from '../../../core/memory/cache';
import { solarMassKg } from '../../../core/physics/constants';
import { failed, succeeded } from '../../../core/result';
import { exposureOf, feedingAt, type Feeding } from '../../../makers/cosmos/holes/feeding';
import { lobesOf } from '../../../makers/cosmos/holes/lobes';
import { drawnSeed } from '../../../universe/address';
import type { Answer, Face, PlaceAsked, UniverseAsked } from '../../../universe/address/faces';
import { placeKey, touches } from '../../../universe/address/place-key';
import { momentAtCosmicGyr } from '../../../universe/ages/cosmic-time';
import type { AgeState } from '../../../universe/ages/face';
import type { GalaxyRecord } from '../../../universe/interface';
import { gravityRadius } from '../../../universe/systems/stars/hole';
import { discOf } from '../../../universe/systems/stars/feeding/hole-disc';
import { FIRST_STARS_GYR } from '../../../universe/time/limit';
import type { Holes } from './gives';
import { ringOf } from './ring';

// source: address/index.ts, loose level-zero words all have y = 0. Use the next branch for the galaxy centre.
export const heartAddress = (galaxy: string) => placeKey({ galaxy, star: [0, 3, 1, 0, 0] });
// source: universe/census/galaxy.ts, the nuclear flicker time in Gyr.
const intervalGyr = .02;

interface Past {
  readonly steps: ({ feeding: Feeding; fluence: number } | null)[];
  stop?: () => void;
}

export function histories() {
  // source: the twenty-heart survey in hearts.test.ts. Retain only fixed samples, never the moving endpoint.
  const saved = new BoundedMap<string, Past>(20, { onEvict: row => row.stop?.() });
  return (ages: Face<AgeState>, address: string) => saved.getOrMake(address, () => {
    const row: Past = { steps: [] };
    row.stop = ages.moved?.(moved => {
      if (touches(moved, address)) {
        saved.delete(address);
        row.stop?.();
      }
    });
    return row;
  });
}

export async function heartAt(ages: Face<AgeState>, asked: PlaceAsked, universe: UniverseAsked, pastOf: ReturnType<typeof histories>): Promise<Answer<Holes>> {
  const { steps } = pastOf(ages, asked.address);
  const present = await ages.of(asked);
  if (!present.ok) return present;
  const host = present.value.galaxy;
  if (!host?.record || host.cosmicGyr < FIRST_STARS_GYR) return failed({ kind: 'nothing-there', address: asked.address, what: 'a nucleus at this date' });
  if (host.bornGyr === null) return failed({ kind: 'part-not-in-yet', what: 'the birth of the galaxy' });
  const history: Feeding[] = [];
  let fluence = 0;
  function add(cosmicGyr: number, { galaxy }: GalaxyRecord): Answer<void> {
    if (!(galaxy.blackHole > 0 && galaxy.eddington >= 0 && galaxy.av >= 0 && Number.isFinite(galaxy.blackHole + galaxy.eddington + galaxy.av))) {
      return failed({ kind: 'outside-law', law: 'galaxy-evolution', says: 'Invalid nuclear mass, feeding or extinction at ' + cosmicGyr + ' Gyr.' });
    }
    const previous = history.at(-1);
    if (previous) fluence += exposureOf(previous, cosmicGyr, galaxy.eddington);
    history.push(feedingAt(cosmicGyr, galaxy.blackHole, galaxy.eddington, galaxy.av, fluence));
    return succeeded(undefined);
  }
  const start = Math.max(host.bornGyr, FIRST_STARS_GYR);
  const samples: { cosmicGyr: number; reading?: ReturnType<typeof ages.of> }[] = [];
  for (let i = 0; start + i * intervalGyr < host.cosmicGyr; i++) {
    const cosmicGyr = start + i * intervalGyr, step = steps[i];
    if (step === null || step?.feeding.cosmicGyr === cosmicGyr) samples.push({ cosmicGyr });
    else {
      const moment = momentAtCosmicGyr(cosmicGyr, universe.how);
      samples.push({ cosmicGyr, reading: ages.of({ address: asked.address, moment }) });
    }
  }
  const readings = await Promise.all(samples.map(sample => sample.reading));
  for (const [i, { cosmicGyr }] of samples.entries()) {
    const past = readings[i];
    if (!past) {
      const step = steps[i];
      if (step) {
        history.push(step.feeding);
        fluence = step.fluence;
      }
      continue;
    }
    if (!past.ok) return past;
    const record = past.value.galaxy?.record;
    if (record) {
      const sampled = add(cosmicGyr, record);
      if (!sampled.ok) return sampled;
      steps[i] = { feeding: Object.freeze(history.at(-1)!), fluence };
    } else if (past.value.phase === 'not yet') steps[i] = null;
    else return failed({ kind: 'part-not-in-yet', what: 'galaxy history at ' + cosmicGyr + ' Gyr' });
  }
  const final = add(host.cosmicGyr, host.record);
  if (!final.ok) return final;
  const { galaxy, axis, address } = host.record;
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
