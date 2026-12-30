import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault, Spot, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import type { Moment } from '../../../universe/time/clock';
import { swingsOf } from '../biospheres/habitat/swings';
import type { PlaceWeb } from '../biospheres/web';
import { dealingsOf } from './dealings';
import { balances, roundsOf } from './rounds';
import { sicknessIn } from './sickness';
import { wanderingAcross } from './wandering';

export interface Asked {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly seed: number;
  readonly moment: Moment;
  readonly address: string | null;
  readonly take: Take;
}
type VerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };
const usage = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say } as const);

function spotOf(lat: number, lon: number, cellM: number): Spot {
  const p = Math.PI / 180;
  return { direction: [Math.cos(lat * p) * Math.cos(lon * p), Math.cos(lat * p) * Math.sin(lon * p), Math.sin(lat * p)], cellM };
}

export async function roundVerb(ask: Asked): Promise<Result<unknown, VerbFault>> {
  const [action, ...numbers] = ask.args, at = numbers.map(Number);
  const parts = placeParts(ask.flags.address ?? ask.address ?? '');
  if (!parts.ok || !parts.value.star || !parts.value.body) return usage('Give a body address with --address');
  if (at.length < 2 || at.length % 2 || !at.every(Number.isFinite) || at.some((x, i) => i % 2 === 0 && Math.abs(x) > 90)) return usage('Give latitude and longitude in degrees, for wandering two or more pairs');
  const { galaxy, star, body } = parts.value, address = placeKey({ galaxy, star, body });
  const face = await ask.take('life');
  if (!face.ok) return face;
  const life = await face.value.of({ address, moment: ask.moment });
  if (!life.ok) return life;
  const webs: PlaceWeb[] = [];
  for (let i = 0; i < at.length; i += 2) {
    const web = life.value.web(spotOf(at[i]!, at[i + 1]!, Number(ask.flags.cell ?? 5000)));
    if (!web.ok) return web;
    webs.push(web.value);
  }
  const web = webs[0]!;
  switch (action) {
    case 'rounds': { const rounds = roundsOf(web); return succeeded({ ...rounds, balance: balances(rounds) }); }
    case 'dealings': return succeeded(dealingsOf(web));
    case 'sickness': return succeeded(sicknessIn(web, { areaM2: Number(ask.flags.area ?? 1e10), tradersPerYear: Number(ask.flags.traders ?? 0) }));
    case 'swings': return succeeded(swingsOf(web, ask.seed).map(({ turn: _, ...swing }) => swing));
    case 'wandering': return webs.length > 1 ? succeeded(wanderingAcross(webs)) : usage('Give two or more places to wander between');
    default: return usage('Choose rounds, dealings, sickness, swings or wandering');
  }
}
