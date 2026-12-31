import { profileMs } from '../../../../../core/tape/profile';
import { texelM } from '../../../../../core/math/geometry/cube';
import { resolvesDistrict } from '../../../../../makers/land/terrain/landforms/erosion/deposits';
import { heard } from '../../../../../core/workers/spawn';
import { failed, succeeded } from '../../../../../core/result';
import { atPlace } from '../../../../../engine/run/fields/addressed';
import type { Land } from '../../../../../makers/land/planet-sites/land/ground/relief';
import type { PlacedPassage } from '../../../../../makers/land/terrain/landforms/water/channels/passage';
import { sayFault, type Answer, type PlaceAsked, type Take, type UniverseAsked } from '../../../../../universe/address/faces';
import { groundPart, placeKey, placeParts, WITHIN, type TileAt } from '../../../../../universe/address/place-key';
import type { Ground } from '../ground/gives';
import type { Opening, PageMaker } from './maker';

export interface GroundSource {
  readonly universe?: UniverseAsked;
  readonly asked: PlaceAsked;
  readonly take: Take;
  roofReady(asked: PlaceAsked, passage: PlacedPassage): boolean;
}

export interface PageGround {
  pageAt(tile: TileAt): Answer<Ground & PageGround>;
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
  let pageAt: PageGround['pageAt'] | undefined;
  return async (here, tile) => {
    if (opening) {
      const first = await opening;
      if (!first.ok) return first;
    }
    if (pageAt) return pageAt(tile);
    opening = atPlace(take, 'ground', here);
    try {
      const ground = await opening;
      if (ground.ok) pageAt = ground.value.pageAt;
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

export function addressedMaker<P>(source: GroundSource, maker: PageMaker<P>): PageMaker<P> {
  const read = sharedGround(source.take);
  const reading = new Map<() => void, () => Opening>();

  return {
    first: maker.first, season: maker.season, solve: maker.solve,
    opening: () => Array.from(reading.values(), describe => describe()),
    ask(job, done, refuse, reason = 'screen', errorPx) {
      if (job.preview || !resolvesDistrict(texelM(job.radiusM, job.level))) return maker.ask(job, done, refuse, reason, errorPx);
      if (source.universe) {
        const { address, moment } = source.asked;
        const district = { universe: source.universe, address, ticks: String(moment) };
        return maker.ask({ ...job, district }, done, refuse, reason, errorPx);
      }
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
      for (const cancel of reading.keys()) cancel();
      maker.stop();
    },
  };
}
