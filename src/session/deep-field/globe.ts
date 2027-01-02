import { openVisit } from '../../search/distance/galaxy';
import { existingWork, hasWorkers, work } from '../../engine/run/jobs';
import { inNameOf } from '../../engine/run/jobs/priority';
import { attemptAsync, failed, succeeded } from '../../core/result';
import type { Globe } from '../../makers/land/planet-sites/living/globe';
import { globeOf, held, hold, mapNote } from '../../makers/land/planet-sites/living/ground/relief';
import { charterSteps, keyOf, type Charter } from '../../makers/land/planet-sites/living/globe';
import { atOnce } from '../../makers/cosmos/galaxy/slices';
import type { Planet } from '../../makers/land/planet-sites/living/record';
import { geologySoon } from '../../makers/land/terrain/geology';
import type { Answer, PlaceAsked, UniverseAsked } from '../../universe/address/faces';
import { atPlace } from '../../engine/run/fields/addressed';
import { BoundedMap } from '../../core/memory/cache';
import type { Jobs, WorldOf } from '../../engine/run/jobs/queue';
import { climates, CRUST, crusts, DRY_CLIMATE, takePart, type PartNote } from './told';
import { landDate } from '../../makers/land/planet-sites/living/land-date';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { crustOf, type Crust } from '../../makers/land/planet-sites/living/crust';
import { historyOwed, historySteps, holdHistory } from '../../makers/land/planet-sites/living/crust-fields';
import type { WorldClimate } from '../../makers/land/climate';
import type { Land } from '../../makers/land/planet-sites/land/ground/relief';
import { worldFor } from '../../engine/run/fields/near';
import { climateOver, heldClimate, keepClimate } from '../../makers/land/planet-sites/living/dry-climate';

export async function globeSoon(planet: Planet, radiusM: number, of?: string, jobs = existingWork()): Promise<Answer<Globe>> {
  const have = held(planet, radiusM);
  if (have) return succeeded(have);
  const visit = openVisit();
  if (visit) {
    const made = await visit.world('globe', { planet, radiusM, of });
    if (!made.ok) return made;
    const { tellMap } = await import('../../kinds/land/planet/requests');
    hold(keyOf(planet, radiusM), made.value);
    if (hasWorkers()) tellMap(work(), mapNote({ planet }, radiusM));
    return succeeded(made.value);
  }
  if (jobs) {
    return attemptAsync(async () => {
      const { terrainOf, tellMap } = await import('../../kinds/land/planet/requests');
      const globe = await terrainOf(jobs, planet, radiusM, inNameOf(of, 'screen'));
      tellMap(jobs, mapNote({ planet }, radiusM));
      return globe;
    }, why => ({ kind: 'not-loaded', face: 'climate', why: String(why) } as const));
  }
  const ready = planet.tectonics ? await geologySoon() : succeeded(undefined);
  return ready.ok ? succeeded(globeOf(planet, radiusM)) : failed({ kind: 'not-loaded', face: 'crust', why: ready.error.message });
}

function tell(topic: string, note: PartNote, jobs: Jobs | undefined) {
  takePart(topic, note);
  jobs?.know(topic, note.key, note);
}
const handsHere = (jobs: Jobs | undefined) => jobs ?? (hasWorkers() ? work() : undefined);

export async function crustSoon(planet: Planet, radiusM: number, of?: string, jobs = existingWork()): Promise<Answer<Crust>> {
  const key = keyOf(planet, radiusM), have = held(planet, radiusM)?.crust ?? crusts.get(key), visit = openVisit();
  if (have) return succeeded(have);
  if (!visit && !jobs) {
    const ready = await geologySoon();
    if (!ready.ok) return failed({ kind: 'not-loaded', face: 'crust', why: ready.error.message });
    return succeeded(crusts.getOrMake(key, () => crustOf(planet, radiusM)));
  }
  const made = visit ? await visit.world('crust', { planet, radiusM, of })
    : await attemptAsync(async () => (await import('../../kinds/land/planet/requests')).crustAsked(jobs!, planet, radiusM, inNameOf(of, 'screen')),
      why => ({ kind: 'not-loaded', face: 'crust', why: String(why) } as const));
  if (made.ok) tell(CRUST, { key, part: made.value }, handsHere(jobs));
  return made;
}

// source: OURS, the past of the plates is made for whoever asks for an earlier date, and the map of today stands until then
export async function plateHistorySoon(crust: Crust, jobs = handsHere(existingWork())): Promise<Answer<void>> {
  const ask = historyOwed(crust);
  if (!ask) return succeeded(undefined);
  if (!jobs) {
    const ready = await geologySoon();
    if (!ready.ok) return failed({ kind: 'not-loaded', face: 'crust', why: ready.error.message });
  }
  const made = await attemptAsync(async () => jobs ? (await import('../../kinds/land/planet/requests')).historyAsked(jobs, ask, 'screen') : atOnce(historySteps(ask)),
    why => ({ kind: 'not-loaded', face: 'crust', why: String(why) } as const));
  if (!made.ok) return made;
  holdHistory(crust, made.value);
  return succeeded(undefined);
}

export async function dryClimateSoon(land: Land, radiusM: number, planet: Planet, of?: string, jobs = existingWork()): Promise<Answer<WorldClimate>> {
  const key = JSON.stringify([land, radiusM, planet]), world = worldFor(land, radiusM), have = heldClimate(world) ?? climates.get(key), visit = openVisit();
  if (have) return succeeded(keepClimate(world, have));
  if (!visit && !jobs) return succeeded(climateOver(world, planet));
  const made = visit ? await visit.world('dry-climate', { land, radiusM, planet, of })
    : await attemptAsync(async () => (await import('../../kinds/land/planet/requests')).dryClimateOf(jobs!, { land, radiusM, planet }, inNameOf(of, 'screen')),
      why => ({ kind: 'not-loaded', face: 'climate', why: String(why) } as const));
  if (made.ok) tell(DRY_CLIMATE, { key, part: made.value }, handsHere(jobs));
  return made.ok ? succeeded(keepClimate(world, made.value)) : made;
}

export async function charterSoon(planet: Planet, radiusM: number, of?: string, jobs = existingWork()): Promise<Answer<Charter>> {
  const visit = openVisit();
  if (visit) return visit.world('charter', { planet, radiusM, of });
  if (!jobs) {
    const ready = planet.tectonics ? await geologySoon() : succeeded(undefined);
    return ready.ok ? succeeded(atOnce(charterSteps(planet, radiusM))) : failed({ kind: 'not-loaded', face: 'crust', why: ready.error.message });
  }
  return attemptAsync(async () => (await import('../../kinds/land/planet/requests')).charterOf(jobs, planet, radiusM, inNameOf(of, 'screen')),
    why => ({ kind: 'not-loaded', face: 'crust', why: String(why) } as const));
}

const MOST_TOLD = 8;
type OpenWorld = (universe: UniverseAsked, asked: PlaceAsked) => Promise<boolean>;
export function tellsOnce(open: OpenWorld) {
  const told = new BoundedMap<string, true>(MOST_TOLD), opening = new Map<string, Promise<void>>();
  return ({ universe, address, ticks }: WorldOf): Promise<unknown> | undefined => {
    const parts = placeParts(address);
    if (!parts.ok || !parts.value.star || !parts.value.body) return;
    const { galaxy, star, body } = parts.value, world = placeKey({ galaxy, star, body }), moment = landDate(BigInt(ticks));
    const key = JSON.stringify([universe, world, String(moment)]);
    if (told.get(key)) return;
    const before = opening.get(key);
    if (before) return before;
    const telling = open(universe, { address: world, moment }).then(isTold => { if (isTold) told.set(key, true); }).finally(() => { opening.delete(key); });
    opening.set(key, telling);
    return telling;
  };
}
export const tellWorld = tellsOnce(openWorld);

// source: OURS, a place that has no such part has nothing to hand over, now or later
const isSettled = (answer: Answer<unknown>) => answer.ok || answer.error.kind === 'nothing-there';
async function openWorld(universe: UniverseAsked, asked: PlaceAsked): Promise<boolean> {
  const { facesOfCard } = await import('../star-systems/births/reader'), take = facesOfCard('surface', universe), crust = await atPlace(take, 'crust', asked);
  if (!crust.ok || !crust.value.surface?.planet || crust.value.surface.planet.giant) return isSettled(crust);
  const { planet, radiusM } = crust.value.surface;
  const parts = await Promise.all([atPlace(take, 'climate', asked), globeSoon(planet, radiusM, asked.address)]);
  const jobs = existingWork();
  if (jobs && planet.pressure > 0) {
    const { readySky } = await import('../../kinds/land/weather/sky/ahead'), { address } = asked, ticks = String(asked.moment);
    readySky(jobs, { ...universe, address, ticks, revision: 0 }, 'nearby');
  }
  return parts.every(isSettled);
}
