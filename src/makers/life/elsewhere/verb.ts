import { failed, succeeded, type Result } from '../../../core/result';
import type { StarSystem } from '../../../universe/systems/record';
import { systemElsewhere } from './from-body';
import { PLACE_KINDS, placeKind } from './kinds';
import { solvePlace } from './solver';
import { seededPlaces } from './twenty';

export interface Asked {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly seed: number;
  readonly how: { readonly imagined: number };
  readonly system?: StarSystem;
}
type VerbFault = { readonly kind: 'usage'; readonly say: string };
const usage = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say } as const);

export function elsewhereVerb(ask: Asked): Result<unknown, VerbFault> {
  const [action, name] = ask.args, imagined = ask.how.imagined > 0 || ask.flags.imagined !== undefined;
  if (action === 'kinds') return succeeded(PLACE_KINDS.map(k => ({ kind: k.kind, words: k.words })));
  if (action === 'places') {
    const count = Number(name ?? 20);
    return Number.isInteger(count) && count > 0 && count <= 500 ? succeeded(seededPlaces(ask.seed, count, imagined)) : usage('Give a number of places from 1 to 500');
  }
  if (action === 'at') {
    const kind = placeKind(name ?? ''), seed = Number(ask.flags.place ?? ask.seed);
    if (!kind || !Number.isSafeInteger(seed)) return usage('Give a kind from elsewhere kinds, and --place as a whole number');
    const place = kind.made(seed);
    return succeeded({ place, verdict: solvePlace(place, seed, imagined) });
  }
  if (action === 'system') {
    if (!ask.system) return usage('Visit a star first with go star');
    return succeeded(systemElsewhere(ask.system, imagined));
  }
  return usage('Choose kinds, places, at or system');
}
