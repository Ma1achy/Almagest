import { add } from '../../core/math/vec';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { TripOrder } from '../../journey/trip/order';
import { failed, succeeded } from '../../core/result';
import type { Answer, Face, PlaceAsked, Take } from '../../universe/address/faces';
import { HOME } from '../../universe/address/home';
import { placeKey, placeParts, WHOLE_UNIVERSE, type PlaceKey, type PlaceParts } from '../../universe/address/place-key';
import { keyOf } from '../../universe/rows';
import type { JourneyOrder } from '../../journey/ship/gives';
import { framing, lensOf, roundLength, type MapCamera, type Stand } from './camera';
import { courseOnMap, routeOnMap } from './course';
import type { MapOf, MapPath, MapPicture, MapRoute, MapViewport } from './gives';
import { webNode } from './levels/web';
import { pickMark, PlaceTree, type PlaceNode } from './tree';

const ABOVE: Stand = [[1, 0, 0], [0, -1, 0], [0, 0, 1]];
const RULER_SHARE = .2;

export function chainOf({ galaxy, star, body, ground }: PlaceParts): PlaceKey[] {
  const out = [placeKey({ galaxy })];
  if (star) out.push(placeKey({ galaxy, star }));
  if (star && body) out.push(placeKey({ galaxy, star, body }));
  if (star && body && ground) out.push(placeKey({ galaxy, star, body, ground }));
  return out;
}

interface Stood { readonly chain: readonly PlaceNode[]; readonly centreM: Vec3; readonly reachM: number; readonly axes: Stand }

export function mapFace(take: Take): Face<MapOf> {
  return { of: async (asked: PlaceAsked): Promise<Answer<MapOf>> => {
    const parts = asked.address === WHOLE_UNIVERSE ? undefined : placeParts(asked.address);
    if (parts && !parts.ok) return failed({ kind: 'nothing-there', address: asked.address, what: 'a place' });
    const chain = parts ? chainOf(parts.value) : [];
    const address = chain.at(-1) ?? WHOLE_UNIVERSE;
    const anchor = parts?.value.galaxy ?? keyOf(HOME);
    const tree = new PlaceTree(webNode(take, asked.moment, anchor));
    let stood: Answer<Stood> | undefined;
    const standing = (async () => {
      const found = await tree.chain(chain);
      if (!found.ok) { stood = found; return; }
      const focus = found.value.at(-1)!, framed = await focus.frame?.();
      if (framed && !framed.ok) { stood = framed; return; }
      const home = chain.length ? undefined : await tree.chain([anchor]);
      stood = succeeded({ chain: found.value, centreM: home?.ok ? home.value.at(-1)!.atM : [0, 0, 0], reachM: framed?.value.reachM ?? focus.reachM, axes: framed?.value.axes ?? focus.axes ?? ABOVE });
    })();
    const view = (viewport: MapViewport, camera?: MapCamera, overlay: readonly MapPath[] = []): Answer<MapPicture> => {
      if (stood && !stood.ok) return stood;
      const at = camera ?? { ...framing(address, stood?.value.reachM ?? 1), offsetM: stood?.value.centreM ?? [0, 0, 0] };
      const lens = lensOf(viewport, at, stood?.value.axes ?? ABOVE);
      if (!lens.ok) return lens;
      const lengthM = roundLength(at.spanM * RULER_SHARE);
      const ruler = { lengthM, px: lengthM * Math.min(viewport.widthPx, viewport.heightPx) / at.spanM };
      if (!stood) return succeeded({ address, camera: at, ruler, marks: [], paths: [], missing: [], coming: ['the place'] });
      const seen = tree.see(stood.value.chain, lens.value, at.offsetM, at.spanM, viewport.most);
      return succeeded({ address, camera: at, ruler, ...seen, paths: [...seen.paths, ...overlay] });
    };
    const settle = async (viewport: MapViewport, camera?: MapCamera): Promise<Answer<MapPicture>> => {
      await standing;
      for (;;) {
        const seen = view(viewport, camera);
        if (!seen.ok || !seen.value.coming.length) return seen;
        await tree.settle();
      }
    };
    return succeeded({
      view, settle,
      pick: (viewport, xPx, yPx, camera) => {
        const found = view(viewport, camera);
        return found.ok ? succeeded(pickMark(found.value.marks, xPx, yPx)) : found;
      },
      course: (from: PlaceKey, order: JourneyOrder, most: number) => courseOnMap(take, asked.moment, address, from, order, most),
      async route(order: TripOrder, most: number): Promise<Answer<MapRoute>> {
        await standing;
        if (!stood?.ok) return stood ?? failed({ kind: 'part-not-in-yet', what: 'the place of the map' });
        if (!chain.length) return failed({ kind: 'outside-law', law: 'route chart', says: 'Draw a route on the map of a galaxy or of a place inside one' });
        const originM = stood.value.chain.slice(2).reduce<Vec3>((sum, node) => add(sum, node.atM), [0, 0, 0]);
        return routeOnMap(take, order, address, originM, most);
      },
    });
  } };
}
