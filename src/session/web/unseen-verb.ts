import { failed, succeeded, type Result } from '../../core/result';
import { CHEAP_FIELD_MS, FIELD_LEVEL_TABLE, WORLD_GLOBE_START_PX } from '../../engine/run/level/field-levels';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { checkPlantedPops, measureStandardWays, STANDARD_WAYS, type StandardWay } from './ways';

const WAY_SET = new Set<string>(STANDARD_WAYS);

export async function popsVerb(ask: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const action = ask.args[0] ?? 'all';
  if (action === 'landing') {
    const { liveIn, inquired } = await import('../agent-tools/answer');
    const live = liveIn(ask);
    if (!live.ok) return live;
    const result = await inquired<import('../inquiry/aside').Waiting>(live.value, { of: 'late' });
    if (!result.ok) return result;
    return succeeded({ landings: result.value?.landings, units: { heightMoves: 'count', largestPx: 'px' } });
  }
  if (action === 'fields') {
    return succeeded({
      cheapThresholdMs: CHEAP_FIELD_MS,
      worldGlobeStartPx: WORLD_GLOBE_START_PX,
      fields: FIELD_LEVEL_TABLE,
      units: { fullCostMs: 'ms', coarseCostMs: 'ms', startWholeRadiusPx: 'px' },
    });
  }
  if (action === 'planted') {
    const planted = checkPlantedPops();
    return succeeded({
      ...planted,
      units: { size: 'px-or-ratio' },
    });
  }
  const visits = action === 'visits' || action === 'all' ? await (await import('../flight/flown')).flyVisits(ask.seed) : undefined;
  if (visits && !visits.ok) return failed({ kind: 'usage', say: visits.error.kind === 'opening' ? visits.error.why : visits.error.faults.join('\n') });
  if (action === 'visits') return succeeded({ visits: visits!.value, units: { latePxS: 'px-s', holes: 'count' } });
  if (action === 'all' || WAY_SET.has(action)) {
    const ways: readonly StandardWay[] = action === 'all' ? STANDARD_WAYS : [action as StandardWay];
    const report = await measureStandardWays(ask.seed, ways, true);
    return succeeded({
      ...report,
      ...visits && { visits: visits.value },
      units: {
        maxTravelPx: 'px',
        maxPopSize: 'px-or-ratio',
        totalLateMs: 'ms',
        stillChanges: 'count',
        latePxS: 'px-s',
        holes: 'count',
      },
    });
  }
  return failed({
    kind: 'usage',
    say: `Choose one of: all, ${STANDARD_WAYS.join(', ')}, planted, fields, visits, landing`,
  });
}
