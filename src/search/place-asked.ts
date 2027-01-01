import { dirAsked } from '../core/math/geometry/direction';
import type { Vector3 } from '../core/math/vec';
import { failed, succeeded, type Result } from '../core/result';
import { planetFacts } from '../makers/land/planet-sites/living/of-body';
import type { VerbAsk } from '../session/plug/contract';
import { placeKey, placeParts, type PlaceKey } from '../universe/address/place-key';
import type { Body, StarSystem } from '../universe/systems/record';

export type AskFault = { readonly kind: 'usage'; readonly say: string };
interface BodyAsk { readonly args: readonly string[]; readonly flags: Readonly<Record<string, string>>; readonly system?: StarSystem }
export const say = (words: string): Result<never, AskFault> => failed({ kind: 'usage', say: words });

export function bodyAsked({ flags, system }: BodyAsk): Result<{ system: StarSystem; body: Body }, AskFault> {
  if (!system) return say('Visit a star first with go star');
  const solid = system.bodies.filter(b => b.kind !== 'star' && !planetFacts(system, b).giant && b.air > 0), body = flags.kind ? system.bodies.find(b => b.id === flags.kind) : solid.find(b => b.make === 'sea') ?? solid[0];
  return body ? succeeded({ system, body }) : say(flags.kind ? `No body ${flags.kind} here` : 'No world with ground and air here');
}

export { dirAsked };

export function worldAsked(ask: BodyAsk & Pick<VerbAsk, 'address'>): Result<{ readonly body: Body; readonly address: PlaceKey; readonly direction: Vector3 }, AskFault> {
  const found = bodyAsked(ask), direction = dirAsked(ask.args);
  if (!found.ok) return found;
  if (!direction.ok) return direction;
  const here = placeParts(ask.address ?? '');
  if (!here.ok || !here.value.star) return say('Visit a star first with go star');
  const { body } = found.value, { galaxy, star } = here.value;
  return succeeded({ body, address: placeKey({ galaxy, star, body: body.id }), direction: [...direction.value] });
}
