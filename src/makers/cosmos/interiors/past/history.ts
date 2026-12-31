import { failed, succeeded, type Result } from '../../../../core/result';
import { momentFromDeltaGyr, STELLAR_LAW_END_GYR } from '../../../../universe/ages/cosmic-time';
import { elapsedGyr } from '../../../../universe/time/now';
import { YEAR_S, type Moment } from '../../../../universe/time/clock';
import { budgetOf, type Budget } from './budget';
import { eventsBetween } from './events';
import { ladderGyr, nodeAtOrBelow } from './ladder';
import { spaceThrough } from './space';
import type { PastAsked, PastEvent, PastFault, Rates, SpaceAt, SpaceThen, Totals, WorldPast, WorldState } from './record';
import { reservoirsAt, solveState, type Solved } from './state';

const NOTHING: Totals = { magmaKm3: 0, airLostPa: 0, waterLostKg: 0, gasLostKg: 0 };
// source: the totals of today feed the reservoirs that the totals are summed from; three passes settle them.
const PASSES = 3;

const later = (totals: Totals, rates: Rates, gyr: number): Totals => ({
  magmaKm3: totals.magmaKm3 + rates.magmaKm3Yr * gyr * 1e9,
  airLostPa: totals.airLostPa + rates.airPaPerS * gyr * 1e9 * YEAR_S,
  waterLostKg: totals.waterLostKg + rates.waterKgS * gyr * 1e9 * YEAR_S,
  gasLostKg: totals.gasLostKg + rates.gasKgS * gyr * 1e9 * YEAR_S,
});

interface Node { readonly ageGyr: number; readonly totals: Totals; readonly solved: Solved }

class Ladder {
  private readonly nodes: Node[] = [];
  constructor(private readonly budget: Budget, private readonly space: SpaceThen, private readonly assumed: Totals) {}

  totalsAt(ageGyr: number): Result<Totals, PastFault> {
    if (ageGyr <= ladderGyr(0)) return succeeded(NOTHING);
    const below = this.node(nodeAtOrBelow(ageGyr));
    return below.ok ? succeeded(later(below.value.totals, below.value.solved.rates, ageGyr - below.value.ageGyr)) : below;
  }

  solve(ageGyr: number, totals: Totals, today: Totals): Result<Solved, PastFault> {
    return solveState(this.budget, reservoirsAt(this.budget, totals, today, ageGyr), totals, this.space(ageGyr), ageGyr);
  }

  private node(wanted: number): Result<Node, PastFault> {
    for (let index = this.nodes.length; index <= wanted; index++) {
      const ageGyr = ladderGyr(index), before = this.nodes[index - 1];
      const totals = before ? later(before.totals, before.solved.rates, ageGyr - before.ageGyr) : NOTHING;
      const solved = this.solve(ageGyr, totals, this.assumed);
      if (!solved.ok) return solved;
      this.nodes.push({ ageGyr, totals, solved: solved.value });
    }
    return succeeded(this.nodes[wanted]!);
  }
}

function settled(budget: Budget, space: SpaceThen): Result<{ ladder: Ladder; today: Totals }, PastFault> {
  let today = NOTHING;
  for (let pass = 1; ; pass++) {
    const ladder = new Ladder(budget, space, today);
    const found = ladder.totalsAt(budget.todayGyr);
    if (!found.ok) return found;
    today = found.value;
    if (pass === PASSES) return succeeded({ ladder, today });
  }
}

export async function worldPast(asked: PastAsked, spaceAt: SpaceAt): Promise<Result<WorldPast, PastFault>> {
  const budget = budgetOf(asked);
  if (!budget) return failed({ kind: 'no-orbit' });
  const space = await spaceThrough(spaceAt, budget.todayGyr);
  return space.ok ? pastWithin(budget, space.value) : space;
}

export function pastThrough(asked: PastAsked, space: SpaceThen): Result<WorldPast, PastFault> {
  const budget = budgetOf(asked);
  return budget ? pastWithin(budget, space) : failed({ kind: 'no-orbit' });
}

function pastWithin(budget: Budget, space: SpaceThen): Result<WorldPast, PastFault> {
  const made = settled(budget, space);
  if (!made.ok) return made;
  const { ladder, today } = made.value, todayGyr = budget.todayGyr, gone = budget.gone;

  function atAge(ageGyr: number): Result<WorldState, PastFault> {
    if (ageGyr < 0) return failed({ kind: 'before-birth', ageGyr });
    if (ageGyr > STELLAR_LAW_END_GYR) return failed({ kind: 'beyond-law', ageGyr, mostGyr: STELLAR_LAW_END_GYR });
    if (gone && ageGyr >= gone.ageGyr) return failed({ kind: 'gone', ageGyr: gone.ageGyr, why: gone.why });
    const totals = ladder.totalsAt(ageGyr);
    if (!totals.ok) return totals;
    const solved = ladder.solve(ageGyr, totals.value, today);
    return solved.ok ? succeeded({ ...solved.value.state, moment: momentFromDeltaGyr(ageGyr - todayGyr) }) : solved;
  }

  return succeeded({
    bornAgeGyr: 0,
    todayAgeGyr: todayGyr,
    atAge,
    at: (moment: Moment) => atAge(todayGyr + elapsedGyr(moment)),
    events(untilGyr = todayGyr): Result<readonly PastEvent[], PastFault> {
      if (untilGyr < 0) return failed({ kind: 'before-birth', ageGyr: untilGyr });
      const out: PastEvent[] = [];
      let before = atAge(0);
      const end = gone ? Math.min(untilGyr, gone.ageGyr * (1 - 1e-9)) : untilGyr;
      for (let index = 0; (index === 0 ? 0 : ladderGyr(index - 1)) < end; index++) {
        if (!before.ok) return before;
        const after = atAge(Math.min(ladderGyr(index), end));
        if (!after.ok) return after;
        const found = eventsBetween(before.value, after.value, atAge);
        if (!found.ok) return found;
        out.push(...found.value);
        before = after;
      }
      if (gone && untilGyr >= gone.ageGyr) out.push({ ageGyr: gone.ageGyr, moment: gone.moment, what: `The world is ${gone.kind}`, why: gone.why });
      return succeeded(out);
    },
  });
}
