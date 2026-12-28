import { chance, interval, median, quantile, round } from '../frame/stats.dev';

export type Arm = 'A' | 'B';
export interface Turn { group: number; arm: Arm; restMs: number }
export function turns(groups: number, seed: number, restMs = 400): Turn[] {
  const next = chance(seed), out: Turn[] = [];
  for (let group = 0; group < groups; group++) for (const arm of [...(next() < .5 ? 'ABBA' : 'BAAB')] as Arm[]) out.push({ group, arm, restMs: Math.round(next() * restMs) });
  return out;
}

export interface Block { group: number; arm: Arm; costs: readonly number[] }
export type Word = 'faster' | 'slower' | 'cannot tell';
export interface Verdict {
  word: Word;
  percent: number | null; lo: number | null; hi: number | null;
  level: number; groups: number;
  groupsFor5: number | null;
  why: string;
}
export interface CompareOptions {
  level?: number;
  looks?: number;
  floor?: number;
  stepMs?: number;
  contended?: boolean;
}
export const LEAST_GROUPS = 5;
const percent = (log: number) => Number.isFinite(log) ? round(100 * (Math.exp(log) - 1), 2) : null;

function judge(logs: number[], o: CompareOptions, what: string): Verdict {
  const level = 1 - (1 - (o.level ?? .95)) / Math.max(1, o.looks ?? 1), floor = Math.log(1 + (o.floor ?? .005)), i = interval(logs, level);
  const z = level > .97 ? 2.6 : 1.96, groupsFor5 = i.n > 1 ? Math.max(LEAST_GROUPS, Math.ceil(((z + .84) * i.sd / Math.log(1.05)) ** 2) + 1) : null;
  const say = (word: Word, why: string): Verdict => ({ word, percent: percent(i.mid), lo: percent(i.lo), hi: percent(i.hi), level: round(level, 4), groups: logs.length, groupsFor5, why });
  if (logs.length < LEAST_GROUPS) return say('cannot tell', `${logs.length} of at least ${LEAST_GROUPS} groups`);
  const shared = o.contended ? '; others used the chip, so the size of the change is not exact' : '';
  if (i.lo > floor) return say('slower', `${what} costs more in B${shared}`);
  if (i.hi < -floor) return say('faster', `${what} costs less in B${shared}`);
  return say('cannot tell', `any change lies between ${percent(i.lo)} and ${percent(i.hi)} %`);
}

export interface Comparison { typical: Verdict; tail: Verdict }
export function compare(blocks: readonly Block[], options: CompareOptions = {}): Comparison {
  const groups = new Map<number, Record<Arm, (readonly number[])[]>>();
  for (const b of blocks) { let g = groups.get(b.group); if (!g) groups.set(b.group, g = { A: [], B: [] }); g[b.arm].push(b.costs); }
  const typical: number[] = [], tail: number[] = [], step = options.stepMs ?? 0; let tooFine = false;
  for (const { A, B } of groups.values()) {
    if (A.length !== 2 || B.length !== 2) continue;
    const n = Math.min(...[...A, ...B].map(c => c.length)), each: number[] = [];
    for (let i = 0; i < n; i++) {
      const [a, c, b, d] = [A[0]![i]!, A[1]![i]!, B[0]![i]!, B[1]![i]!];
      if ([a, b, c, d].every(x => x > 0 && Number.isFinite(x))) each.push((Math.log(b) + Math.log(d) - Math.log(a) - Math.log(c)) / 2);
    }
    const asked = Array.from({ length: n }, (_, i) => i).filter(i => [...A, ...B].some(c => Number.isFinite(c[i]!))).length;
    if (each.length < Math.max(4, asked / 2)) continue;
    if (median([...A, ...B].flat()) < 10 * step) tooFine = true;
    typical.push(median(each));
    const t = (c: readonly number[]) => Math.log(quantile(c, .95));
    tail.push((t(B[0]!) + t(B[1]!) - t(A[0]!) - t(A[1]!)) / 2);
  }
  const out = { typical: judge(typical, options, 'the typical frame'), tail: judge(tail, options, 'the slow frame') };
  if (options.contended) out.tail = { ...out.tail, word: 'cannot tell', why: 'others used the chip: slow frames may be theirs' };
  if (tooFine) for (const v of [out.typical, out.tail]) { v.word = 'cannot tell'; v.why = `the frames are under ten steps of the clock (${step} ms)`; }
  return out;
}
