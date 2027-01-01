import { BoundedMap } from '../../../core/memory/cache';
import { failed, succeeded } from '../../../core/result';
import type { Answer, Face, PlaceAsked, UniverseAsked } from '../../../universe/address/faces';
import { touches } from '../../../universe/address/place-key';
import { momentAtCosmicGyr } from '../../../universe/ages/cosmic-time';
import type { AgeState } from '../../../universe/ages/face';
import type { GalaxyRecord } from '../../../universe/interface';
import { FIRST_STARS_GYR } from '../../../universe/time/limit';
import { exposureOf, feedingAt, type Feeding } from './feeding';

// source: universe/census/galaxy.ts, the nuclear flicker time in Gyr.
const INTERVAL_GYR = .02;

interface Past {
  readonly steps: ({ feeding: Feeding; fluence: number } | null)[];
  stop?: () => void;
}

export type PastOf = (ages: Face<AgeState>, address: string) => Past;

export function pasts(): PastOf {
  // source: the twenty-heart survey in hearts.test.ts. Retain only fixed samples, never the moving endpoint.
  const saved = new BoundedMap<string, Past>(20, { onEvict: row => row.stop?.() });
  return (ages, address) => saved.getOrMake(address, () => {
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

export async function feedingPast(ages: Face<AgeState>, asked: PlaceAsked, universe: UniverseAsked, pastOf: PastOf):
Promise<Answer<{ readonly record: GalaxyRecord; readonly history: readonly Feeding[] }>> {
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
  for (let i = 0; start + i * INTERVAL_GYR < host.cosmicGyr; i++) {
    const cosmicGyr = start + i * INTERVAL_GYR, step = steps[i];
    samples.push(step === null || step?.feeding.cosmicGyr === cosmicGyr ? { cosmicGyr }
      : { cosmicGyr, reading: ages.of({ address: asked.address, moment: momentAtCosmicGyr(cosmicGyr, universe.how) }) });
  }
  const readings = await Promise.all(samples.map(({ reading }) => reading));
  for (const [i, { cosmicGyr }] of samples.entries()) {
    const past = readings[i], step = steps[i];
    if (!past) {
      if (!step) continue;
      history.push(step.feeding);
      fluence = step.fluence;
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
  return final.ok ? succeeded({ record: host.record, history }) : final;
}
