import { len, sub } from '../../core/math/vec';
import { failed, succeeded, type Result } from '../../core/result';
import { addressed } from '../../names';
import { spacePlace } from '../../session/flight/space-place';
import type { VerbAsk, VerbFault } from '../../session/plug/contract';
import { atPlace } from '../../engine/run/fields/addressed';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { seconds } from '../../universe/time/clock';
import { LIMITS } from './match';
import type { FinderCard, FindRequest } from '../../universe/address/find';
import { inSystems, starsFor } from './systems';

export const normalized = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[-\s]+/g, ' ').trim();
export const finderFor = (query: string, card: FinderCard) => card.names.map(normalized)
  .find(name => name === query || card.byTrait && query.startsWith(name + ' '));

const bad = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say } as const);

// source: camera/flight/state.ts, half-angle of the vertical field of view used for framing a body.
const FIND_LENS_DEG = 50;
function command(address: string, moment: bigint, radiusM: number, ground: boolean) {
  const fitM = radiusM / Math.sin(FIND_LENS_DEG * Math.PI / 360);
  return `go ${JSON.stringify(address)} --${ground ? 'height' : 'distance'} ${Number(fitM.toPrecision(12))} --lens ${FIND_LENS_DEG} --ticks ${moment}`;
}

export async function registeredFind(ask: VerbAsk, query: string, scope: string, most: number): Promise<Result<unknown, VerbFault>> {
  const finder = ask.finders?.find(({ card }) => finderFor(query, card));
  if (!finder) return bad('Give a recorded kind. Use find kinds to list them');
  const { card, take } = finder;
  const read = addressed(scope);
  if (!read.ok) return read;
  const address = read.value, parsed = placeParts(address);
  if (!parsed.ok) return bad('Give a catalogue address after near');
  if (ask.flags['within-mpc'] || ask.flags.within && ask.flags['within-pc']) return bad('Give one search radius with --within in parsecs');
  const radiusPc = Number(ask.flags.within ?? ask.flags['within-pc'] ?? card.radiusPc ?? LIMITS.reach * 1e6);
  if (!(radiusPc > 0 && radiusPc <= LIMITS.reach * 1e6)) return bad('Give a positive search radius of at most ' + LIMITS.reach * 1e6 + ' parsecs');
  const budget = Number(ask.flags.budget ?? LIMITS.results);
  if (!Number.isSafeInteger(budget) || budget < 1 || budget > LIMITS.systems) return bad('Give --budget from 1 to ' + LIMITS.systems);
  const { moment, seed, how } = ask;
  const space = await spacePlace(ask.take, { address, moment }, parsed.value);
  if (!space.ok) return space;
  const core = { address: placeKey({ galaxy: parsed.value.galaxy, star: parsed.value.star }), moment };
  const age = parsed.value.star && !space.value ? await atPlace(ask.take, 'ages', core) : undefined;
  if (age && !age.ok) return age;
  const centrePc = space.value?.atPc ?? age?.value.catalogue?.atPc;
  if (parsed.value.star && !centrePc) return failed({ kind: 'nothing-there', address, what: 'centre of the search at this date' });
  const centre = centrePc ?? [0, 0, 0];
  const trait = query.slice(finderFor(query, card)!.length).trim();
  const context: FindRequest = { address, moment, seed, how, take, parts: parsed.value, centrePc: centre, radiusPc, budget, trait,
    at: (name, place) => atPlace(take, name, place), stars: () => starsFor(context), systems: inspect => inSystems(context, inspect) };
  const found = await card.read(context);
  if (!found.ok) return found;
  const hits = found.value.matches.map(item => ({ ...item, distancePc: len(sub(item.atPc, centre)) }))
    .filter(item => item.distancePc <= radiusPc).sort((a, b) => a.distancePc - b.distancePc || (a.address < b.address ? -1 : 1));
  const matches = hits.slice(0, most).map(({ atPc, size, moment: when = moment, ...item }) => ({ ...item, moment: when, dateS: seconds(when),
    go: command(item.address, when, item.radiusM, size === 'ground') }));
  const marks = matches.map(({ address, name, why, moment }) => ({ address, label: name ?? why, moment }));
  return succeeded({ address, moment, matches, marks, unavailable: found.value.unavailable ?? [],
    covered: { galaxy: parsed.value.galaxy, centrePc: centre, radiusPc, examined: found.value.examined, budget,
      truncated: found.value.truncated, omitted: hits.length - matches.length } });
}
