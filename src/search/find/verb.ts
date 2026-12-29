import { failed, succeeded, type Result } from '../../core/result';
import { addressed } from '../../names';
import { isNumber } from '../../names/number';
import type { FactPreview, MissingFact } from '../../session/inquiry/gives';
import type { VerbAsk, VerbFault } from '../../session/plug/contract';
import { WHOLE_UNIVERSE } from '../../universe/address/place-key';
import type { Moment } from '../../universe/time/clock';
import { LIMITS } from './match';
import { readTags } from '../tagged';
import { catalogueNear, type ReadPreviews } from '../catalogue/near';
import type { PlaceAsked, Take } from '../../universe/address/faces';

const normal = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[-\s]+/g, ' ').trim();

export interface FindPage {
  readonly address: string;
  readonly moment: Moment;
  readonly matches: readonly FactPreview[];
  readonly marks: readonly { readonly address: string; readonly label: string; readonly moment: Moment }[];
  readonly unavailable: readonly MissingFact[];
}

export async function findPlaces(ask: VerbAsk): Promise<Result<FindPage, VerbFault>> {
  const [words = '', scope = ask.address ?? WHOLE_UNIVERSE] = ask.args;
  const exact = isNumber(words);
  const address = addressed(exact ? words : scope);
  if (!address.ok) return address;
  const tags = (ask.flags.tags ?? '').split(',').map(normal).filter(Boolean);
  const query = normal(words);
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
  const most = Number(ask.flags.n ?? LIMITS.results);
  if (!Number.isSafeInteger(most) || most < 1 || most > LIMITS.results) {
    return failed({ kind: 'usage', say: `Choose a result count from 1 to ${LIMITS.results}` });
  }
  const at = { address: address.value, moment: ask.moment };
  const reach = mpc !== undefined ? { radiusMpc } : pc !== undefined ? { radiusPc } : undefined;
  const found = reach ? await catalogueNear(ask.take, at, reach, LIMITS.results) : await scopeFacts(ask.take, at, exact);
  if (!found.ok) return found;
  const { tags: said, rest } = readTags(words, true);
  const unique = new Map(found.value.previews.map(preview => [preview.address, preview]));
  const matches = [...unique.values()].filter(preview => {
    if (exact) return true;
    if (ask.flags.nearby && preview.address === at.address) return false;
    const kinds = preview.tags.map(normal);
    if (!tags.every(tag => kinds.includes(tag))) return false;
    const name = normal(preview.name.name);
    if (!query || kinds.includes(query) || name.includes(query)) return true;
    return said.length > 0 && said.every(tag => !tag.not && kinds.includes(normal(tag.id))) && (!rest || name.includes(normal(rest)));
  }).slice(0, most);
  const marks = matches.map(({ address, name }) => ({ address, label: name.name, moment: ask.moment }));
  return succeeded({ ...at, matches, marks, unavailable: found.value.unavailable });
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
