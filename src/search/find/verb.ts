import { failed, succeeded, type Result } from '../../core/result';
import { addressed } from '../../names';
import { isNumber } from '../../names/number';
import type { FactPreview, MissingFact } from '../../session/inquiry/gives';
import type { VerbAsk, VerbFault } from '../../session/plug/contract';
import { placeParts, WHOLE_UNIVERSE } from '../../universe/address/place-key';
import { realSkyOver } from '../../universe/address/home';
import { laidPlace } from '../../universe/systems/laid';
import type { Moment } from '../../universe/time/clock';
import { peopleAt } from './people';
import { findGalaxies, galaxyWords } from './galaxy';
import { KINDS } from '../../universe/census/galaxy';
import { LIMITS } from './match';
import { asksForShips, readTags } from '../tagged';
import { catalogueNear, type ReadPreviews } from '../catalogue/near';
import { finderFor, normalized as normal, registeredFind } from './registered';
import type { PlaceAsked, Take } from '../../universe/address/faces';

export interface FindPage {
  readonly address: string;
  readonly moment: Moment;
  readonly matches: readonly FactPreview[];
  readonly marks: readonly { readonly address: string; readonly label: string; readonly moment: Moment }[];
  readonly unavailable: readonly MissingFact[];
  readonly candidate?: { address: string; haloMassSun: number; unverified: string };
  readonly covered?: { readonly examined: number; readonly radiusMpc: number; readonly coveredMpc: number; readonly truncated: boolean };
}

export async function findAsked(ask: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const near = ask.args.length >= 3 && ask.args.at(-2) === 'near' ? ask.args.length - 2 : -1;
  if (near >= 0 && (near === 0 || near + 2 !== ask.args.length)) return failed({ kind: 'usage', say: 'Use find WHAT near ADDRESS' });
  const last = ask.args.at(-1) ?? '';
  const legacy = near < 0 && ask.args.length > 1 && (last.includes('/') && /^-?\d/.test(last) || isNumber(last));
  const words = ask.args.slice(0, near >= 0 ? near : legacy ? -1 : undefined).join(' ');
  const scope = near >= 0 || legacy ? last : ask.address ?? WHOLE_UNIVERSE;
  const query = normal(words);
  if (query === 'kinds') return succeeded({ kinds: ['galaxy', ...KINDS, ...ask.finders?.flatMap(({ card }) => card.names) ?? []] });
  const most = Number(ask.flags.n ?? LIMITS.results);
  if (!Number.isSafeInteger(most) || most < 1 || most > LIMITS.results) {
    return failed({ kind: 'usage', say: `Choose a result count from 1 to ${LIMITS.results}` });
  }
  const galaxy = galaxyWords(words);
  if (galaxy) {
    return findGalaxies(ask, galaxy, scope, near >= 0 || legacy);
  }
  const finder = ask.finders?.some(({ card }) => finderFor(query, card));
  if (finder && (query !== 'people' || near >= 0 || ask.flags.within !== undefined) || ask.flags.within !== undefined) {
    return registeredFind(ask, query, scope, most);
  }
  return findPlaces({ ...ask, args: [words, scope] });
}

export async function findPlaces(ask: VerbAsk): Promise<Result<FindPage, VerbFault>> {
  const [words = '', scope = ask.address ?? WHOLE_UNIVERSE] = ask.args;
  const query = normal(words);
  const most = Number(ask.flags.n ?? LIMITS.results);
  if (!Number.isSafeInteger(most) || most < 1 || most > LIMITS.results) {
    return failed({ kind: 'usage', say: `Choose a result count from 1 to ${LIMITS.results}` });
  }
  const galaxy = galaxyWords(words || ask.flags.tags || '');
  if (galaxy) {
    return findGalaxies(ask, galaxy, scope, scope !== ask.address && scope !== WHOLE_UNIVERSE);
  }
  const exact = isNumber(words);
  const address = addressed(exact ? words : scope);
  if (!address.ok) return address;
  const tags = (ask.flags.tags ?? '').split(',').map(normal).filter(Boolean);
  if (!query && !tags.length && !ask.flags.nearby) return failed({ kind: 'usage', say: 'Give a name or a tag to find' });
  const { 'within-mpc': mpc, 'within-pc': pc } = ask.flags;
  if ((mpc !== undefined && pc !== undefined) || (exact && (mpc !== undefined || pc !== undefined))) {
    return failed({ kind: 'usage', say: 'Give one search radius or a catalogue number' });
  }
  const radiusMpc = Number(mpc), radiusPc = Number(pc);
  if (mpc !== undefined && !(radiusMpc > 0 && radiusMpc <= LIMITS.reach)) {
    return failed({ kind: 'usage', say: `Give a radius above zero and at most ${LIMITS.reach} Mpc` });
  }
  if (pc !== undefined && !(radiusPc > 0 && Number.isFinite(radiusPc))) return failed({ kind: 'usage', say: 'Give a positive finite radius in pc' });
  const at = { address: address.value, moment: ask.moment };
  const reach = mpc !== undefined ? { radiusMpc } : pc !== undefined ? { radiusPc } : undefined;
  const { tags: said, rest } = readTags(words, true);
  const population = (tag: string) => tag === 'people' || tag === 'peopled';
  const census = tags.some(population) || said.some(tag => !tag.not && population(tag.id));
  const parts = placeParts(at.address);
  const body = parts.ok && !parts.value.thing && !parts.value.ground ? parts.value.body : undefined;
  const found = reach ? await catalogueNear(ask.take, at, reach, LIMITS.results)
    : census && !exact && body ? succeeded({ previews: [{ address: at.address, name: { name: body, full: at.address }, tags: [], numbers: [] }], unavailable: [] })
    : await scopeFacts(ask.take, at, exact);
  if (!found.ok) return found;
  const laid = !exact && realSkyOver(ask) ? laidPlace(words) : undefined;
  const known = laid && laid !== at.address ? await scopeFacts(ask.take, { address: laid, moment: ask.moment }, true) : undefined;
  if (known && !known.ok) return known;
  const checked = census && !exact ? await peopleAt(ask.take, ask.moment, found.value) : found;
  if (!checked.ok) return checked;
  const unique = new Map([...known?.value.previews ?? [], ...checked.value.previews].map(preview => [preview.address, preview]));
  const matches = [...unique.values()].filter(preview => {
    if (exact) return true;
    if (ask.flags.nearby && preview.address === at.address) return false;
    const kinds = preview.tags.map(normal);
    if (!tags.every(tag => kinds.includes(tag))) return false;
    const name = normal(preview.name.name);
    if (preview.address === laid || !query || kinds.includes(query) || name.includes(query)) return true;
    return said.length > 0 && said.every(tag => !tag.not && kinds.includes(normal(tag.id))) && (!rest || name.includes(normal(rest)));
  }).slice(0, most);
  const marks = matches.map(({ address, name }) => ({ address, label: name.name, moment: ask.moment }));
  const unavailable = [...checked.value.unavailable];
  if (tags.some(asksForShips) || said.some(({ id }) => asksForShips(id))) {
    unavailable.push({ address: at.address, stage: 'ship', fault: { kind: 'part-not-in-yet', what: 'a catalogue of ships in flight' } });
  }
  return succeeded({ ...at, matches, marks, unavailable });
}

async function scopeFacts(take: Take, at: PlaceAsked, exact: boolean): Promise<Result<ReadPreviews, VerbFault>> {
  const facts = await take('facts');
  if (!facts.ok) return facts;
  const found = await facts.value.of(at);
  if (!found.ok) return found;
  const { address, name, numbers, tags, nearby, unavailable } = found.value;
  const own = { address, name, numbers, tags };
  return succeeded({ previews: exact ? [own] : [own, ...nearby], unavailable: unavailable ?? [] });
}
