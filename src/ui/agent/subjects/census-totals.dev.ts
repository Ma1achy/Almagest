import { sayFault } from '../../../session/plug/register';
import type { ProbeFault } from '../../inspect/inspection.dev';

export interface CensusCount {
  readonly state: 'answer' | 'empty' | 'refused' | 'not in yet' | 'fault';
  readonly reason?: string;
  readonly count: number;
  readonly examples: readonly { address: string; go: string; next: string; value?: unknown }[];
}

export const faultWords = (error: ProbeFault) => error.kind === 'usage' || error.kind === 'question-failed' ? error.say : sayFault(error);
export function censusFault(error: ProbeFault): Pick<CensusCount, 'state' | 'reason'> {
  if (error.kind === 'not-in-yet' || error.kind === 'part-not-in-yet') return { state: 'not in yet', reason: faultWords(error) };
  if (error.kind === 'question-failed' || error.kind === 'not-loaded' || error.kind === 'circle') return { state: 'fault', reason: faultWords(error) };
  if (error.kind === 'nothing-there') return { state: 'refused', reason: error.what };
  return { state: 'refused', reason: faultWords(error) };
}

export function censusCounts(rows: readonly (Pick<CensusCount, 'state' | 'reason'> & { example: CensusCount['examples'][number] })[]): CensusCount[] {
  const groups = new Map<string, { state: CensusCount['state']; reason?: string; count: number; examples: CensusCount['examples'][number][] }>();
  for (const { state, reason, example } of rows) {
    const key = JSON.stringify([state, reason]);
    const row = groups.get(key) ?? { state, reason, count: 0, examples: [] };
    row.count++;
    if (row.examples.length < 2) row.examples.push(example);
    groups.set(key, row);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.state.localeCompare(b.state) || (a.reason ?? '').localeCompare(b.reason ?? ''));
}

export function censusDelta(previous: readonly CensusCount[], current: readonly CensusCount[]) {
  const key = ({ state, reason }: CensusCount) => JSON.stringify([state, reason]);
  const before = new Map(previous.map(row => [key(row), row])), after = new Map(current.map(row => [key(row), row]));
  return [...new Set([...before.keys(), ...after.keys()])].flatMap(id => {
    const left = before.get(id), right = after.get(id), delta = (right?.count ?? 0) - (left?.count ?? 0);
    if (!delta) return [];
    const { state, reason } = (right ?? left)!;
    return [{ state, reason, before: left?.count ?? 0, after: right?.count ?? 0, delta }];
  });
}
