import { failed, succeeded, type Result } from '../../../core/result';
import { inspectWays, type WayPlace } from '../../../engine/simulate/ways/inspect.dev';
import { sourceOfWorld } from '../../../engine/simulate/ways/world-source';
import { designs } from '../../../makers/shared/records/design/designs';
import { moverOf } from '../../../makers/shared/records/families/mover';
import { sayFault } from '../../../makers/shared/records/faults';
import { read } from '../../../makers/shared/records/design/recipe';
import { lanesAsked, shipAsked } from '../../../journey/ways/inspect.dev';
import type { WayBodyRecord } from '../../../makers/built/ways/record';
import type { BareSession } from '../../../session/index';
import { steps } from '../../../universe/time/clock';
import { usage, type Request } from '../../verbs.mjs';

function grown(recipe: string): Result<WayBodyRecord, { readonly kind: 'bad-recipe'; readonly why: string }> {
  const record = read(recipe, designs());
  if (!record.ok) return failed({ kind: 'bad-recipe', why: sayFault(record.error) });
  const body = moverOf(record.value);
  return body ? succeeded(body) : failed({ kind: 'bad-recipe', why: `${record.value.name} is no mover` });
}
function placeOf({ travel }: BareSession): WayPlace {
  const system = travel?.stars.system ?? undefined, world = travel && (travel.grounded.find(b => b.id === travel.target) ?? travel.grounded[0]), sphere = world && travel.sphere(world.id);
  return { grown, ...world && sphere?.land && { source: sourceOfWorld({ address: `system:${system?.spec.seed}/${world.id}`, radiusM: sphere.radiusM, land: sphere.land, pressurePa: world.air, warmthK: world.warmth }) } };
}

export function wayFor(session: BareSession, { args: [action = 'bases', ...words], flags }: Request) {
  const now = session.clock.now, at = flags.at === undefined ? undefined : steps(Number(flags.at));
  if (action === 'lanes' || action === 'ship') {
    const system = session.travel?.stars.system ?? usage('Visit a star first with go star');
    if (action === 'lanes') return lanesAsked(system, words, now);
    const flown = shipAsked(system, words, now, at);
    return flown.ok ? flown.value : usage(`No way for a ship: ${flown.error.why}`);
  }
  const answer = inspectWays({ action, words, now, at, layer: String(flags.kind ?? 'ground'), heightM: Number(flags.height ?? 0) }, placeOf(session));
  if (answer.ok) return answer.value;
  const { kind, ...facts } = answer.error;
  return usage(`${kind.replaceAll('-', ' ')}: ${JSON.stringify(facts)}`);
}
