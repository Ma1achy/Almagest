import { asin, dot, len, unit, type Vector3 } from '../../core/math/vec';
import { failed, succeeded, type Result } from '../../core/result';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { placeKey, placeParts } from '../../universe/address/place-key';
import type { PlaceAsked, Spot, Take } from '../../universe/address/faces';
import type { PictureOf, SurfaceHere } from '../../engine/render/matter/gives';
import { catalogueFor, lightAtBody, mappedPicture, recipeAt, visibleBands } from '../../engine/render/matter/surface/answers';
import { groundSky } from '../../kinds/land/planet/land/page/sky';

async function illumination(take: Take, asked: PlaceAsked, spot: Spot, here: SurfaceHere, design?: PictureOf['design']) {
  const face = await take('light');
  if (!face.ok) return face.error;
  const light = await lightAtBody(face.value, asked, design);
  if (!light.ok) return light.error;
  const sky = here.sky ?? (here.page && here.pointM && groundSky(here.page, here.pointM, here.normal));
  const beam = light.value.incident({ ...spot, heightM: here.heightM, horizonSine: sky?.horizonSine }, visibleBands);
  if (!beam.ok) return beam.error;
  const sun = beam.value.sun;
  const elevationRad = asin(dot(spot.direction, sun));
  const horizonRad = sky && asin(sky.horizonSine(sun));
  return { elevationRad, horizonRad, wavelengthUm: visibleBands.channels.map(channel => channel[0]![0]), incident: beam.value, neighbours: sky?.returns };
}

export async function surfaceAsked({ args, address, flags, take, moment, seed }: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const direction = args.slice(0, 3).map(Number) as Vector3;
  const cellM = Number(args[3]);
  const length = len(direction);
  if (!Number.isFinite(length))
    return failed({ kind: 'usage', say: 'Give a nonzero direction X Y Z and a positive cell width in metres' } as const);
  const parts = placeParts(args[4] ?? address ?? '');
  if (!parts.ok || !parts.value.body)
    return failed({ kind: 'usage', say: 'Give the place key of a body, ground tile or thing' } as const);
  const asked = { address: placeKey(parts.value), moment };
  const picture = await take('picture');
  if (!picture.ok) return picture;
  const surface = await mappedPicture(picture.value, asked);
  if (!surface.ok) return surface;
  const table = await catalogueFor(surface.value, take, asked);
  if (!table.ok) return table;
  const spot = { direction: unit(direction, length), cellM };
  const found = recipeAt(surface.value, table.value, spot);
  if (!found.ok) return found;
  const { recipe, here } = found.value;
  const why = here.placement ?? { kind: 'part-not-in-yet', what: 'surface placement cause' };
  return succeeded({ seed, ...asked, ...spot, stuffId: here.stuffId, recipe, normal: here.normal, pointM: here.pointM, cause: here.cause,
    ...here.page?.missing && { missing: { kind: 'part-not-in-yet', what: here.page.missing } },
    coveredM: here.coveredM, roughness: here.roughness, ...flags.why && { why, triangle: here.triangle, groundFields: here.groundFields, illumination: await illumination(take, asked, spot, here, surface.value.design) } });
}
