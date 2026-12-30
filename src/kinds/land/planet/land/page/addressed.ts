import { texelM } from '../../../../../core/math/geometry/cube';
import { resolvesDistrict } from '../../../../../makers/land/terrain/landforms/erosion/deposits';
import { heard } from '../../../../../core/workers/spawn';
import { failed, succeeded } from '../../../../../core/result';
import { atPlace } from '../../../../../engine/run/fields/addressed';
import type { Land } from '../../../../../makers/land/planet-sites/land/ground/relief';
import type { PlacedPassage } from '../../../../../makers/land/terrain/landforms/water/channels/passage';
import { sayFault, type Answer, type PlaceAsked, type Take } from '../../../../../universe/address/faces';
import { placeKey, placeParts, type TileAt } from '../../../../../universe/address/place-key';
import type { Ground } from '../ground/gives';
import type { PageMaker } from './maker';

export interface GroundSource {
  readonly asked: PlaceAsked;
  readonly take: Take;
  roofReady(asked: PlaceAsked, passage: PlacedPassage): boolean;
}

export interface PageGround {
  pageLand(ready: (passage: PlacedPassage) => boolean): Land;
}

export function pageLand(opened: Ground & Partial<PageGround>, ready: (p: PlacedPassage) => boolean): Answer<Land> {
  if (!opened.land) return failed({ kind: 'part-not-in-yet', what: 'a ground page recipe' });
  if (!opened.pageLand) return failed({ kind: 'part-not-in-yet', what: 'ground with resolved roofs' });
  return succeeded(opened.pageLand(ready));
}

export async function addressedLand(source: GroundSource, tile: TileAt): Promise<Answer<{ land: Land; radiusM: number }>> {
  const { asked, take } = source;
  const place = placeParts(asked.address);
  if (!place.ok || !place.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a body with ground' });
  const { galaxy, star, body } = place.value;
  const here = { address: placeKey({ galaxy, star, body, ground: tile }), moment: asked.moment };
  const ground = await atPlace(take, 'ground', here);
  if (!ground.ok) return ground;
  const land = pageLand(ground.value, passage => source.roofReady(here, passage));
  return land.ok ? succeeded({ land: land.value, radiusM: ground.value.radiusM }) : land;
}

export function addressedMaker<P>(source: GroundSource, maker: PageMaker<P>): PageMaker<P> {
  const reading = new Set<() => void>();
  return {
    ask(job, done, refuse, reason, errorPx) {
      if (!resolvesDistrict(texelM(job.radiusM, job.level))) return maker.ask(job, done, refuse, reason, errorPx);
      let drop: ReturnType<PageMaker<P>['ask']>;
      function cancel() { reading.delete(cancel); drop?.(); }
      reading.add(cancel);
      heard(addressedLand(source, job).then(answer => {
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
      for (const cancel of reading) cancel();
      maker.stop();
    },
  };
}
