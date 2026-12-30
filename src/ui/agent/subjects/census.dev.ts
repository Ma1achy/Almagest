import { attempt, failed, succeeded, type Result } from '../../../core/result';
import type { FactPreview, Facts, FactStep } from '../../../session/inquiry/gives';
import type { VerbFault } from '../../../session/plug/contract';
import { placeParts } from '../../../universe/address/place-key';
import { wordsOf } from '../../verbs.mjs';
import { field as valueAt } from '../../universe/conditions.dev';
import { censusCounts, censusDelta, censusFault, type CensusCount } from './census-totals.dev';
import type { InspectionAsk, Probe } from '../../inspect/inspection.dev';

const last = new WeakMap<object, { key: string; seed: number; moment: string; counts: CensusCount[] }>();
const commandOf = (words: string[]) => words.map(word => /[\s>]/.test(word) ? JSON.stringify(word) : word).join(' ');
const empty = (value: unknown) => value === null || value === false || value === 0 || (Array.isArray(value) && !value.length);

function queryWords(args: readonly string[]) {
  return args.length === 1 && args[0] ? wordsOf(args[0]) : [...args];
}

export async function askWorld(world: Pick<FactPreview, 'address'>, probe: Probe, query: string[], path?: string, trace?: string[], read: Probe = probe) {
  const { address } = world, answer = await read(query, address);
  const example = { address, go: `go ${JSON.stringify(address)}`, next: commandOf(query.map(word => word.replaceAll('{world}', address))) };
  if (!answer.ok && !trace) return { ...censusFault(answer.error), example };
  const selected = answer.ok && path ? attempt(() => valueAt(answer.value, path), cause => ({ kind: 'no-reading', reason: cause instanceof Error ? cause.message : String(cause) } as const)) : undefined;
  const value = answer.ok ? selected ? selected.ok ? selected.value : undefined : answer.value : undefined;
  if (!answer.ok || value === undefined || empty(value)) {
    const next = trace ?? ['why', '{world}'];
    example.next = commandOf(next.map(word => word.replaceAll('{world}', address)));
    const cause = await probe(next, address);
    if (!cause.ok) return { ...censusFault(cause.error), example: { ...example, value } };
    const record = cause.value as { steps?: readonly FactStep[]; why?: readonly string[]; reasons?: readonly string[] } | null;
    const missing = Array.isArray(record?.steps) ? record.steps.filter(step => step?.fault).at(-1)?.fault : undefined;
    if (missing) return { ...censusFault(missing), example: { ...example, value } };
    if (!answer.ok) return { ...censusFault(answer.error), example: { ...example, value } };
    const reason = (Array.isArray(record?.reasons) && record.reasons.find(value => typeof value === 'string'))
      || (Array.isArray(record?.why) && record.why.find(value => typeof value === 'string'))
      || (selected && !selected.ok ? selected.error.reason : 'Empty reading');
    return { state: 'empty' as const, reason, example: { ...example, value } };
  }
  return { state: 'answer' as const, example: { ...example, value } };
}

export async function census(ask: InspectionAsk): Promise<Result<unknown, VerbFault>> {
  const { inspection, flags, args, how } = ask, query = queryWords(args);
  if (!inspection || !query.length) return failed({ kind: 'usage', say: 'Open a visit and use census QUESTION --worlds N.' });
  const worlds = Number(flags.worlds ?? 10), seed = Number(flags.seed ?? ask.seed);
  // source: .job/older/a-town.md, stellar neighbourhood used for the ocean-world survey
  const mostStars = Number(flags.stars ?? Math.max(64, worlds)), radiusPc = Number(flags.radius ?? 1000);
  if (![worlds, seed, mostStars].every(Number.isSafeInteger) || worlds < 1 || seed < 0 || mostStars < 1 || !Number.isFinite(radiusPc) || radiusPc <= 0) {
    return failed({ kind: 'usage', say: 'Use positive whole --worlds and --stars, a whole --seed and a positive --radius in parsecs.' });
  }
  const here = ask.address && seed === ask.seed ? placeParts(ask.address) : undefined;
  let galaxy = flags.galaxy ?? (here?.ok ? here.value.galaxy : undefined);
  const moment = String(ask.moment);
  if (!galaxy) {
    const { openAddress } = await import('../../../session/workers/address');
    const opened = await openAddress({ at: null, seed, how, time: ask.moment });
    if (!opened.ok) return succeeded({ summary: { requested: worlds, surveyed: 0 }, units: { requested: 'worlds', surveyed: 'worlds' }, seed, moment,
      firstMissing: { state: 'refused', reason: opened.error.message }, next: 'help census' });
    galaxy = opened.value.opened.address;
  }
  const port = await inspection.probe(seed), probe = port.ask;
  const field = query[0] === 'field' || query.length === 1 && query[0]?.includes('.');
  let read = probe;
  if (field) {
    const id = query[0] === 'field' ? query[1] : query[0];
    if (!id) return failed({ kind: 'usage', say: 'Give a registered field ID after census field.' });
    const opened = (await import('./world-field.dev')).fieldProbe(id, ask, seed, port);
    if (!opened.ok) return failed({ kind: 'usage', say: opened.error.kind === 'usage' ? opened.error.say : `Read help census for ${id}.` });
    read = opened.value;
  }
  const question = ['star-tree', 'near', galaxy, '0', '0', '0', String(radiusPc), String(mostStars)];
  const located = await probe(question, galaxy);
  if (!located.ok) return succeeded({ summary: { requested: worlds, surveyed: 0 }, units: { requested: 'count', surveyed: 'count', radiusPc: 'pc' },
    seed, galaxy, moment, radiusPc, firstMissing: censusFault(located.error), next: commandOf(question) });
  const rows = [], gaps = [], seen = new Set<string>();
  const trace = flags.trace ? wordsOf(flags.trace) : undefined;
  for (const star of located.value as readonly { address: string }[]) {
    if (rows.length === worlds) break;
    const facts = await probe(['facts', star.address], star.address);
    if (!facts.ok) {
      gaps.push({ ...censusFault(facts.error), example: { address: star.address, go: commandOf(['go', star.address]), next: commandOf(['facts', star.address]) } });
      continue;
    }
    const catalogue = facts.value as Facts;
    for (const world of catalogue.nearby) {
      if (rows.length === worlds) break;
      if (seen.has(world.address) || !world.tags.some(tag => ['planet', 'moon', 'dwarf'].includes(tag))) continue;
      if (flags.tag && !world.tags.includes(flags.tag)) continue;
      seen.add(world.address);
      rows.push(await askWorld(world, probe, query, flags.value, trace, read));
    }
    for (const gap of catalogue.unavailable ?? []) gaps.push({ ...censusFault(gap.fault), example: { address: gap.address, go: commandOf(['go', gap.address]), next: commandOf(['facts', gap.address]) } });
  }
  const counts = censusCounts(rows), catalogueGaps = censusCounts(gaps);
  const key = JSON.stringify([query, flags.value, trace, flags.tag, worlds, galaxy, radiusPc, mostStars, how]);
  const previous = last.get(inspection.visit);
  last.set(inspection.visit, { key, counts, seed, moment });
  const next = commandOf(['census', commandOf(query), '--worlds', String(worlds), '--seed', String(seed), '--galaxy', galaxy,
    '--radius', String(radiusPc), '--stars', String(rows.length < worlds ? 2 * mostStars : mostStars),
    ...flags.tag ? ['--tag', flags.tag] : [], ...flags.value ? ['--value', flags.value] : [], ...flags.trace ? ['--trace', flags.trace] : [], '--full']);
  return succeeded({ seed, moment, galaxy, radiusPc, question: query, counts, catalogueGaps,
    summary: { requested: worlds, surveyed: rows.length, catalogueGaps: gaps.length, shortfall: worlds - rows.length },
    units: { radiusPc: 'pc', moment: 'clock ticks', count: 'worlds', requested: 'worlds', surveyed: 'worlds', shortfall: 'worlds' },
    ...(previous && { previous: previous.key === key ? { seed: previous.seed, moment: previous.moment, delta: censusDelta(previous.counts, counts) }
      : { state: 'different question or sampling plan' } }),
    ...(flags.full && { rows }), next });
}
