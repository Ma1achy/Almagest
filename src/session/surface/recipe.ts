import { len, unit, type Vector3 } from '../../core/math/vec';
import { failed, succeeded, type Result } from '../../core/result';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { recipeAt } from '../../engine/render/matter/surface/answers';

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
  const surface = await picture.value.of(asked);
  if (!surface.ok) return surface;
  const substances = await take('substances');
  if (!substances.ok) return substances;
  const table = await substances.value.of(asked);
  if (!table.ok) return table;
  const spot = { direction: unit(direction, length), cellM };
  const found = recipeAt(surface.value, table.value, spot);
  if (!found.ok) return found;
  const { recipe, here } = found.value;
  const why = here.placement ?? { kind: 'part-not-in-yet', what: 'surface placement cause' };
  return succeeded({ seed, ...asked, ...spot, stuffId: here.stuffId, recipe, normal: here.normal,
    coveredM: here.coveredM, roughness: here.roughness, ...flags.why && { why } });
}
