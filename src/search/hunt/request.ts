import { isUniverse, LAST_UNIVERSE } from '../../core/random/universe';
import { succeeded, type Result } from '../../core/result';
import { unusable } from '../../session/agent-tools/answer';
import type { VerbAsk, VerbFault } from '../../session/plug/contract';
import { COARSEST, TIDE } from '../../universe/address/field';
import { DEEPEST } from '../../universe/catalogue/hosts';
import { read, type Question } from '../ask';
import { LIMITS, SEARCH_BATCH } from '../find/match';

export type Target = { kind: 'hole' } | { kind: 'brightness' } | { kind: 'edge' } | { kind: 'disc' } | { kind: 'system'; question: Question; host?: Question };
export type HuntRequest = Pick<VerbAsk, 'how' | 'moment'> & {
  target: Target; first: number; last: number; level: number; keep: number; budget: number;
};
export interface Match { seed: number; address: string; score: number; facts: Record<string, number | string | number[]> }
export interface Progress {
  checked: number; seedsDone: number; seeds: number; found: number; matches: Match[]; rankedBy: string;
}
function targetOf(text: string): Target | undefined {
  const words = text.replace(/^(?:a|an|two) /, '');
  if (/^(?:empty )?hole(?: in a level)?$/.test(words)) return { kind: 'hole' };
  if (/^(?:edge|seam|neighbou?ring tiles that disagree)$/.test(words)) return { kind: 'edge' };
  if (/^(?:leap in )?brightness(?: between levels)?$/.test(words)) return { kind: 'brightness' };
  if (/^(?:thick )?disc edge[ -]on$/.test(words)) return { kind: 'disc' };
  const [body, by, extra] = words.split(' by ');
  if (!body || extra !== undefined) return;
  const { question, rest } = read(body.replace(/\bgiant$/, 'giant planet'));
  if (!question || rest || question.aim.of === 'galaxy') return;
  if (by === undefined) return { kind: 'system', question };
  const host = read(by);
  if (host.rest || host.question?.aim.of !== 'star' || host.question.range.distance || host.question.range.suns) return;
  return { kind: 'system', question, host: host.question };
}

export function huntRequest({ args, flags, seed, how, moment }: Pick<VerbAsk, 'args' | 'flags' | 'seed' | 'how' | 'moment'>): Result<HuntRequest, VerbFault> {
  const target = targetOf(args.join(' ').trim().toLowerCase().replace(/\s+/g, ' '));
  if (!target) return unusable('Try hunt ringed giant by a red star, thick disc edge-on, hole, edge or brightness');
  const [first, last] = flags.seeds ? flags.seeds.split(':').map(Number) : [seed, seed];
  if (!isUniverse(first) || !isUniverse(last) || first > last) return unusable('Give --seeds FIRST:LAST in increasing order from 1 to ' + LAST_UNIVERSE);
  const level = Number(flags.level ?? (target.kind === 'edge' ? TIDE : DEEPEST));
  if (flags.level && target.kind !== 'hole' && target.kind !== 'brightness') return unusable('Use --level with hole or brightness');
  if (level < COARSEST || level > DEEPEST) return unusable('Give a web level from ' + COARSEST + ' to ' + DEEPEST);
  const keep = Number(flags.n ?? 5);
  const maximum = target.kind === 'system' ? LIMITS.systems : LIMITS.galaxies;
  const budget = Number(flags.budget ?? (target.kind === 'system' || target.kind === 'disc' ? SEARCH_BATCH : 8));
  if (!Number.isSafeInteger(budget) || budget < 1 || budget > maximum) return unusable('Use --budget from 1 to ' + maximum + ' per seed');
  return succeeded({ target, level, how, moment, first, last, keep, budget });
}
