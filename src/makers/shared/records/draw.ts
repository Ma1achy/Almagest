import { childOf, draw as chance } from '../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Bases } from './design/bases';
import { blend } from './design/blend';
import { sayFault, type RecordFault } from './faults';
import { fits } from './design/fits';
import type { DesignRecord, Loan, Place, RecordKind } from './form';
import { lend } from './design/lend';
import { vary } from './design/vary';

export interface Drawn { readonly record: DesignRecord; readonly refusals: readonly string[] }
interface Weighed { readonly design: DesignRecord; readonly weight: number }

function pick(from: readonly Weighed[], u: number): DesignRecord | undefined {
  let left = u * from.reduce((sum, x) => sum + x.weight, 0);
  return (from.find(x => (left -= x.weight) < 0) ?? from.at(-1))?.design;
}
const loansOf = (to: DesignRecord, from: DesignRecord): Loan[] =>
  Object.entries(to.parts).flatMap(([slot, part]) => Object.entries(from.parts).filter(([, p]) => p.fits === part.fits).map(([fromSlot]) => ({ slot, from: from.id, fromSlot })));
const MOST_BLENDED = 0.5, LEAST_FAR = 0.25;

export function draw(kind: RecordKind, place: Place, seed: number, bases: Bases): Result<Drawn, RecordFault> {
  const read = bases.ofKind(kind).map(design => ({ design, fit: fits(design, place) }));
  const able = read.filter(x => x.fit.score > 0).map(x => ({ design: x.design, weight: x.fit.score }));
  const first = pick(able, chance(seed, 'records.first'));
  if (!first) {
    const closest = read.sort((a, b) => a.fit.why.length - b.fit.why.length)[0];
    return failed({ kind: 'nothing-fits', closest: closest?.design.id ?? kind, why: closest?.fit.why.join(', ') ?? 'there are none' });
  }
  const friends = able.filter(x => x.design !== first && x.design.family === first.family && x.design.goesWith.some(tag => first.goesWith.includes(tag)));
  const friend = pick(friends, chance(seed, 'records.friend')), way = chance(seed, 'records.way'), far = LEAST_FAR + (1 - LEAST_FAR) * chance(seed, 'records.far'), own = childOf(seed, 'species');
  const varied = (from: Result<DesignRecord, RecordFault>) => from.ok ? vary(from.value, own, far, bases) : from;
  const tries: (() => Result<DesignRecord, RecordFault>)[] = [];
  if (friend && way < 1 / 3) tries.push(() => varied(blend(first.id, friend.id, MOST_BLENDED * chance(seed, 'records.share'), own, bases)));
  else if (friend && way < 2 / 3) {
    const loans = loansOf(first, friend), loan = loans[Math.floor(chance(seed, 'records.loan') * loans.length)];
    if (loan) tries.push(() => varied(lend(first, loan.slot, loan.from, loan.fromSlot, bases)));
  }
  tries.push(() => vary(first, own, far, bases), () => vary(first, own, LEAST_FAR, bases), () => vary(first, childOf(own, 'species'), LEAST_FAR, bases));

  const refusals: string[] = [];
  for (const attempt of tries) {
    const made = attempt();
    if (made.ok) return succeeded({ record: made.value, refusals });
    refusals.push(sayFault(made.error));
  }
  return failed({ kind: 'all-refused', refusals });
}
