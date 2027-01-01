import { visitFor } from '../distance/galaxy';
import { failed, succeeded, unhandled, type Result } from '../../core/result';
import { addressed } from '../../names';
import { numberOf } from '../../names/number';
import { webCentreMpc } from '../../session/flight/web';
import type { VerbAsk, VerbFault } from '../../session/plug/contract';
import { outsideTime } from '../../session/web/observation';
import { catalogueCauses, recipeNow } from '../../session/web/recipe';
import { placeParts, WHOLE_UNIVERSE } from '../../universe/address/place-key';
import { placeOf } from '../../universe/catalogue';
import { catalogueAddress } from '../../universe/catalogue/address';
import { GALAXY_REACH_MPC, type GalaxyBatch } from '../../universe/catalogue/search';
import { keyOf } from '../../universe/rows';
import { searchWeb } from '../../universe/web/search';
import { read } from '../ask';
import { GALAXY_ORDERS } from './galaxy-words';
import { galaxyNumbers, galaxyTags } from '../catalogue/galaxy';
import { tagsOf } from '../catalogue/tags';
import { LIMITS } from './match';
import type { FindPage } from './verb';

export const galaxyWords = (words: string) => {
  const { question, rest } = read(words);
  return question?.aim.of === 'galaxy' && !rest ? { aim: question.aim, order: question.order, distancePc: question.range.distance } : undefined;
};

type GalaxyQuestion = NonNullable<ReturnType<typeof galaxyWords>>;
const bad = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say } as const);

export async function findGalaxies(
  ask: VerbAsk, question: GalaxyQuestion, scope: string, explicit: boolean,
): Promise<Result<FindPage, VerbFault>> {
  const { flags, how, moment } = ask;
  const address = addressed(scope);
  if (!address.ok) return address;
  const parts = placeParts(address.value);
  const target = catalogueAddress(parts.ok ? parts.value.galaxy : address.value);
  const eye = explicit ? undefined : ask.findEye;
  const root = address.value === WHOLE_UNIVERSE || address.value === 'web';
  if (!eye && !target.ok && !root) return bad('Give a catalogue address for the centre of the search');
  const origin = eye ?? (target.ok ? target.value : placeOf(webCentreMpc));
  if ((flags['within-mpc'] !== undefined || flags['within-pc'] !== undefined || flags.within !== undefined) && question.distancePc ||
      [flags['within-mpc'], flags['within-pc'], flags.within].filter(value => value !== undefined).length > 1) return bad('Give one search radius');
  const reachMpc = flags['within-mpc'] !== undefined ? Number(flags['within-mpc'])
    : Number(flags['within-pc'] ?? flags.within ?? question.distancePc?.[1] ?? LIMITS.reach * 1e6) / 1e6;
  const budget = Number(flags.budget ?? LIMITS.systems), most = Number(flags.n ?? 20);
  if (!(reachMpc > 0 && reachMpc <= GALAXY_REACH_MPC)) return bad(`Give a positive finite radius of at most ${GALAXY_REACH_MPC} Mpc`);
  if (!Number.isSafeInteger(budget) || budget < 1 || budget > LIMITS.systems) return bad('Give --budget from 1 to ' + LIMITS.systems);
  const now = recipeNow(how, moment, false);
  if (!now.ok) return outsideTime(now.error);
  const { aim } = question;
  const tags = (flags.tags ?? '').toLowerCase().split(',').map(t => t.trim().replaceAll('-', ' ')).filter(Boolean);
  const search = {
    wish: { kinds: aim.kinds, ...aim.wish, eta: now.value.eta, reach: reachMpc,
      ...flags.nearby && target.ok && { omit: target.value },
      ...tags.length && { tags } },
    anchor: target.ok ? target.value : undefined,
    order: GALAXY_ORDERS[question.order], budget, most,
  };
  if (question.order === 'hot' || question.order === 'cold') return bad('Choose a galaxy order by distance, brightness, mass or size');
  const format = (part: GalaxyBatch): FindPage => {
    const matches = part.matches.map(({ address, galaxy, distanceMpc, inclinationDeg }) => {
      const key = keyOf(address), label = numberOf({ galaxy: address }) ?? key;
      return { address: key, name: { name: label, full: label }, tags: [...new Set([
        ...galaxyTags(galaxy, galaxy.kind), ...tagsOf({ of: 'galaxy', galaxy }).map(tag => tag.id.replaceAll('-', ' ')),
      ])], numbers: [
        { what: 'Distance', value: distanceMpc, unit: 'Mpc' },
        ...inclinationDeg === undefined ? [] : [{ what: 'Inclination', value: inclinationDeg, unit: 'degrees' }],
        ...galaxyNumbers(galaxy),
      ] };
    });
    return { address: address.value, moment, matches, marks: matches.map(m => ({ address: m.address, label: m.name.name, moment })),
      ...part.candidate && { candidate: { ...part.candidate, address: keyOf(part.candidate.address),
        unverified: 'Stellar mass, shape, star formation, merger history and ranking still need checking.' } },
      unavailable: [], covered: { examined: part.examined, radiusMpc: reachMpc, coveredMpc: part.coveredMpc, truncated: part.truncated } };
  };
  let page = format({ matches: [], examined: 0, coveredMpc: 0, truncated: false });
  if (!ask.findStop?.aborted) ask.findProgress?.(page);
  const hosts = search.wish.logStars ? await visitFor(ask.seed, how)?.hosts() : undefined;
  if (hosts && !hosts.ok) return hosts;
  const found = await searchWeb({ seed: ask.seed, causes: catalogueCauses(how) }, search, origin, batch => {
    page = format(batch);
    ask.findProgress?.(page);
  }, ask.findStop, hosts?.value);
  if (found.ok) return succeeded(page);
  switch (found.error.kind) {
    case 'catalogue worker': return failed({ kind: 'not-loaded', face: 'Find', why: found.error.message });
    case 'cell': case 'halo': case 'member': case 'merged': case 'light-cone': case 'hidden': case 'record': case 'no-reader':
      return failed({ kind: 'nothing-there', address: scope, what: found.error.message });
    default: return unhandled(found.error);
  }
}
