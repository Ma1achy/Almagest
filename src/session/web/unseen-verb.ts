import { failed, succeeded, type Result } from '../../core/result';
import { CHEAP_FIELD_MS, FIELD_LEVEL_TABLE, WORLD_GLOBE_START_PX } from '../../engine/run/level/field-levels';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { checkPlantedPops, measureStandardWays, STANDARD_WAYS, type StandardWay } from './ways';

const WAY_SET = new Set<string>(STANDARD_WAYS);

export async function popsVerb(ask: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const action = ask.args[0] ?? 'all';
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
  if (action === 'visits') {
    const { flyVisits } = await import('../flight/flown');
    const flown = await flyVisits(ask.seed);
    return flown.ok ? succeeded({ visits: flown.value, units: { latePxS: 'px-s', holes: 'count' } })
      : failed({ kind: 'usage', say: flown.error.kind === 'opening' ? flown.error.why : flown.error.faults.join('\n') });
  }
  if (action === 'all' || WAY_SET.has(action)) {
    const ways: readonly StandardWay[] = action === 'all' ? STANDARD_WAYS : [action as StandardWay];
    const report = await measureStandardWays(ask.seed, ways, true);
    return succeeded({
      ...report,
      units: {
        maxTravelPx: 'px',
        maxPopSize: 'px-or-ratio',
        totalLateMs: 'ms',
        stillChanges: 'count',
      },
    });
  }
  return failed({
    kind: 'usage',
    say: `Choose one of: all, ${STANDARD_WAYS.join(', ')}, planted, fields, visits`,
  });
}
