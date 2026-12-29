import { failed, succeeded, type Result } from '../../../../core/result';
import { momentFromDeltaGyr, STELLAR_LAW_END_GYR } from '../../../../universe/ages/cosmic-time';
import { elapsedGyr } from '../../../../universe/time/now';
import { YEAR_S, type Moment } from '../../../../universe/time/clock';
import { budgetOf, type Budget } from './budget';
import { eventsBetween } from './events';
import { ladderGyr, nodeAtOrBelow, spaceGyr, spaceNodeAtOrBelow } from './ladder';
import type { PastAsked, PastEvent, PastFault, Rates, Space, SpaceAt, Totals, WorldPast, WorldState } from './record';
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

class SpaceRound {
  private readonly held = new Map<number, Promise<Result<Space | null, PastFault>>>();
  constructor(private readonly budget: Budget, private readonly spaceAt: SpaceAt) {}

  node(index: number): Promise<Result<Space | null, PastFault>> {
    let found = this.held.get(index);
    if (!found) this.held.set(index, found = this.spaceAt(momentFromDeltaGyr(spaceGyr(index) - this.budget.todayGyr))
      .then(answer => answer.ok ? answer : failed({ kind: 'face', fault: answer.error })));
    return found;
  }

  async at(ageGyr: number): Promise<Result<Space | null, PastFault>> {
    const index = ageGyr <= spaceGyr(0) ? 0 : spaceNodeAtOrBelow(ageGyr);
    const low = await this.node(index);
    if (!low.ok || ageGyr <= spaceGyr(index)) return low;
    const high = await this.node(index + 1);
    if (!high.ok) return high;
    if (!low.value || !high.value) return succeeded(low.value ?? high.value);
    const share = (ageGyr - spaceGyr(index)) / (spaceGyr(index + 1) - spaceGyr(index));
    const a = low.value, b = high.value, between = (x: number, y: number) => x + (y - x) * share;
    return succeeded({
      radiusM: between(a.radiusM, b.radiusM), xuvLossKgS: between(a.xuvLossKgS, b.xuvLossKgS),
      windLossKgS: between(a.windLossKgS, b.windLossKgS), fieldT: between(a.fieldT, b.fieldT), shield: a.shield,
    });
  }
}

class Ladder {
  private readonly nodes: Node[] = [];
  private growing: Promise<PastFault | null> = Promise.resolve(null);
  constructor(private readonly budget: Budget, private readonly space: SpaceRound, private readonly assumed: Totals) {}

  async totalsAt(ageGyr: number): Promise<Result<Totals, PastFault>> {
    if (ageGyr <= ladderGyr(0)) return succeeded(NOTHING);
    const below = await this.node(nodeAtOrBelow(ageGyr));
    return below.ok ? succeeded(later(below.value.totals, below.value.solved.rates, ageGyr - below.value.ageGyr)) : below;
  }

  async solve(ageGyr: number, totals: Totals, today: Totals): Promise<Result<Solved, PastFault>> {
    const space = await this.space.at(ageGyr);
    return space.ok ? solveState(this.budget, reservoirsAt(this.budget, totals, today, ageGyr), totals, space.value, ageGyr) : space;
  }

  private async node(wanted: number): Promise<Result<Node, PastFault>> {
    this.growing = this.growing.then(async () => {
      for (let index = this.nodes.length; index <= wanted; index++) {
        const ageGyr = ladderGyr(index), before = this.nodes[index - 1];
        const totals = before ? later(before.totals, before.solved.rates, ageGyr - before.ageGyr) : NOTHING;
        const solved = await this.solve(ageGyr, totals, this.assumed);
        if (!solved.ok) return solved.error;
        this.nodes.push({ ageGyr, totals, solved: solved.value });
      }
      return null;
    });
    const fault = await this.growing;
    const node = this.nodes[wanted];
    if (node) return succeeded(node);
    this.growing = Promise.resolve(null);
    return failed(fault!);
  }
}

async function settled(budget: Budget, space: SpaceRound): Promise<Result<{ ladder: Ladder; today: Totals }, PastFault>> {
  let today = NOTHING;
  for (let pass = 1; ; pass++) {
    const ladder = new Ladder(budget, space, today);
    const found = await ladder.totalsAt(budget.todayGyr);
    if (!found.ok) return found;
    today = found.value;
    if (pass === PASSES) return succeeded({ ladder, today });
  }
}

export async function worldPast(asked: PastAsked, spaceAt: SpaceAt): Promise<Result<WorldPast, PastFault>> {
  const budget = budgetOf(asked);
  if (!budget) return failed({ kind: 'no-orbit' });
  const made = await settled(budget, new SpaceRound(budget, spaceAt));
  if (!made.ok) return made;
  const { ladder, today } = made.value, todayGyr = budget.todayGyr;

  async function atAge(ageGyr: number): Promise<Result<WorldState, PastFault>> {
    if (ageGyr < 0) return failed({ kind: 'before-birth', ageGyr });
    if (ageGyr > STELLAR_LAW_END_GYR) return failed({ kind: 'beyond-law', ageGyr, mostGyr: STELLAR_LAW_END_GYR });
    const totals = await ladder.totalsAt(ageGyr);
    if (!totals.ok) return totals;
    const solved = await ladder.solve(ageGyr, totals.value, today);
    return solved.ok ? succeeded({ ...solved.value.state, moment: momentFromDeltaGyr(ageGyr - todayGyr) }) : solved;
  }

  return succeeded({
    bornAgeGyr: 0,
    todayAgeGyr: todayGyr,
    atAge,
    at: (moment: Moment) => atAge(todayGyr + elapsedGyr(moment)),
    async events(untilGyr = todayGyr): Promise<Result<readonly PastEvent[], PastFault>> {
      if (untilGyr < 0) return failed({ kind: 'before-birth', ageGyr: untilGyr });
      const out: PastEvent[] = [];
      let before = await atAge(ladderGyr(0));
      for (let index = 1; ladderGyr(index - 1) < untilGyr; index++) {
        if (!before.ok) return before;
        const after = await atAge(Math.min(ladderGyr(index), untilGyr));
        if (!after.ok) return after;
        const found = await eventsBetween(before.value, after.value, atAge);
        if (!found.ok) return found;
        out.push(...found.value);
        before = after;
      }
      return succeeded(out);
    },
  });
}
