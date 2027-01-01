import { inSlices } from '../../../../../makers/cosmos/galaxy/slices';
import { profileMs } from '../../../../../core/tape/profile';
import { showsDistricts } from './districted';
import { heard } from '../../../../../core/workers/spawn';
import { failed, succeeded } from '../../../../../core/result';
import { atPlace } from '../../../../../engine/run/fields/addressed';
import type { Land } from '../../../../../makers/land/planet-sites/land/ground/relief';
import type { PlacedPassage } from '../../../../../makers/land/terrain/landforms/water/channels/passage';
import { sayFault, type Answer, type PlaceAsked, type Take, type UniverseAsked } from '../../../../../universe/address/faces';
import { groundPart, placeKey, placeParts, WITHIN, type TileAt } from '../../../../../universe/address/place-key';
import type { Ground } from '../ground/gives';
import { drawnWhole, type Opening, type PageMaker } from './maker';
import type { PageJob } from './work';
import { existingWork } from '../../../../../engine/run/jobs/index';

export interface GroundSource {
  readonly universe?: UniverseAsked;
  readonly asked: PlaceAsked;
  readonly take: Take;
  roofReady(asked: PlaceAsked, passage: PlacedPassage): boolean;
}

export interface PageGround {
  pageSteps(tile: TileAt): Generator<void, Answer<Ground & PageGround>>;
  pageLand(ready: (passage: PlacedPassage) => boolean): Land;
}

export function pageLand(opened: Ground & Partial<PageGround>, ready: (p: PlacedPassage) => boolean): Answer<Land> {
  if (!opened.land) return failed({ kind: 'part-not-in-yet', what: 'a ground page recipe' });
  if (!opened.pageLand) return failed({ kind: 'part-not-in-yet', what: 'ground with resolved roofs' });
  return succeeded(opened.pageLand(ready));
}

type ReadGround = (here: PlaceAsked, tile: TileAt) => Promise<Answer<Ground & Partial<PageGround>>>;

export function sharedGround(take: Take): ReadGround {
  let opening: ReturnType<ReadGround> | undefined;
  let pageSteps: PageGround['pageSteps'] | undefined;
  return async (here, tile) => {
    if (opening) {
      const first = await opening;
      if (!first.ok) return first;
    }
    if (pageSteps) return inSlices(pageSteps(tile));
    opening = atPlace(take, 'ground', here);
    try {
      const ground = await opening;
      if (ground.ok) pageSteps = ground.value.pageSteps;
      return ground;
    } finally {
      opening = undefined;
    }
  };
}

export async function addressedLand(source: GroundSource, tile: TileAt, read?: ReadGround): Promise<Answer<{ land: Land; radiusM: number }>> {
  const { asked, take } = source;
  const place = placeParts(asked.address);
  if (!place.ok || !place.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a body with ground' });
  const { galaxy, star, body } = place.value;
  const here = { address: placeKey({ galaxy, star, body, ground: tile }), moment: asked.moment };
  const ground = await (read ? read(here, tile) : atPlace(take, 'ground', here));
  if (!ground.ok) return ground;
  const land = pageLand(ground.value, passage => source.roofReady(here, passage));
  return land.ok ? succeeded({ land: land.value, radiusM: ground.value.radiusM }) : land;
}

export function addressedMaker<P>(source: GroundSource, maker: PageMaker<P>, wake?: () => void): PageMaker<P> {
  const read = sharedGround(source.take), { universe } = source;
  const district = universe && { universe, address: source.asked.address, ticks: String(source.asked.moment) };
  let districted = !district, opening = false, stopped = false;
  // source: an arrival on the twin at a world never visited, the crust, the climate and the waters came 12 s after the first ground, and then 3 to 7 s in each hand until its first page
  function openDistricts(job: PageJob, errorPx?: () => number) {
    if (opening) return;
    opening = true;
    const over = () => { opening = false; };
    heard(Promise.resolve(existingWork()?.tellWorld?.(district!)).then(() => {
      if (stopped) return;
      maker.ask({ ...job, district }, () => { districted = true; wake?.(); }, over, 'screen', errorPx);
    }, over), 'Opening the districts of ' + source.asked.address);
  }
  const reading = new Map<() => void, () => Opening>();

  return {
    first: maker.first, climate: maker.climate, solve: maker.solve,
    ...maker.feet && { feet: (ask, reason, px) => maker.feet!({ ...ask, ...district && !districted && { plain: true } }, reason, px) },
    get districted() { return districted; },
    opening: () => Array.from(reading.values(), describe => describe()),
    ask(job, done, refuse, reason = 'screen', errorPx) {
      if (job.preview || !showsDistricts(job.radiusM, job.level)) return maker.ask(job, done, refuse, reason, errorPx);
      if (district && !districted && !drawnWhole(job)) {
        openDistricts(job, errorPx);
        return maker.ask({ ...job, plain: true }, done, refuse, reason, errorPx);
      }
      if (district) return maker.ask({ ...job, district }, done, refuse, reason, errorPx);
      let drop: ReturnType<PageMaker<P>['ask']>;
      function cancel() { reading.delete(cancel); drop?.(); }
      const sinceMs = profileMs();
      reading.set(cancel, () => ({
        source: 'planet', job: 'ground', state: 'opening ground source', short: false,
        about: source.asked.address + WITHIN + groundPart(job), waitedMs: profileMs() - sinceMs,
        askedPx: errorPx?.() ?? 0, askedBy: [reason],
      }));
      heard(addressedLand(source, job, read).then(answer => {
        if (!reading.delete(cancel)) return;
        if (!answer.ok) return refuse(sayFault(answer.error));
        if (answer.value.radiusM !== job.radiusM) return refuse('Use the radius of this body at the requested date.');
        drop = maker.ask({ ...job, ...answer.value }, done, refuse, reason, errorPx);
      }, error => {
        if (reading.delete(cancel)) refuse(String(error));
      }), 'Opening ground at ' + source.asked.address);
      return cancel;
    },
    stop() {
      stopped = true;
      for (const cancel of reading.keys()) cancel();
      maker.stop();
    },
  };
}
