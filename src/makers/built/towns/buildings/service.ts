import { failed, succeeded } from '../../../../core/result';
import type { Answer, Face, Faces } from '../../../../universe/address/faces';
import { read, type Moment } from '../../../../universe/time/clock';
import type { BuildingStage } from './gives';

const WORK: Readonly<Partial<Record<string, BuildingStage>>> = {
  '@buildings.started': 'building',
  '@buildings.opened': 'use',
  '@buildings.repaired': 'repair',
  '@buildings.ruined': 'ruin',
  '@buildings.rebuilt': 'rebuilding',
  '@buildings.reopened': 'use',
};
type Changes = Faces['changes'] extends Face<infer Reading> ? Reading : never;
const invalid = { kind: 'outside-law', law: 'building work',
  says: 'Record building, use, repair, ruin or rebuilding in order at the plot.' } as const;

export interface BuildingService {
  readonly stage: BuildingStage;
  readonly built: Moment;
  readonly maintained: Moment;
  readonly abandoned?: Moment;
}

interface StageTransition {
  readonly from: readonly BuildingStage[];
  readonly atBuilt?: true;
  readonly refresh?: true;
  readonly abandon?: true;
  readonly rebuild?: true;
}

const TRANSITIONS: Readonly<Record<BuildingStage, StageTransition>> = {
  building: { from: ['use'], atBuilt: true },
  use: { from: ['building', 'repair', 'rebuilding'], refresh: true },
  repair: { from: ['use', 'repair'], refresh: true },
  ruin: { from: ['building', 'use', 'repair', 'ruin', 'rebuilding'], abandon: true },
  rebuilding: { from: ['ruin'], rebuild: true },
};

export function serviceAt(built: Moment, fall: Moment | undefined, moment: Moment, records: Changes['records']): Answer<BuildingService> {
  const events: { moment: Moment; order: number; work: BuildingStage }[] = [];
  for (const record of records) {
    const work = WORK[record.field];
    if (!work) continue;
    const date = read(record.since);
    if (!date.ok) return failed(invalid);
    if (date.value > moment) continue;
    if (record.op !== 'set' || record.value !== true) return failed(invalid);
    if (date.value < built) return failed(invalid);
    events.push({ moment: date.value, order: record.order, work });
  }
  if (fall !== undefined && fall >= built && fall <= moment) events.push({ moment: fall, order: -1, work: 'ruin' });
  events.sort((a, b) => a.moment < b.moment ? -1 : a.moment > b.moment ? 1 : a.order - b.order);
  let stage: BuildingStage = 'use';
  let maintained = built, abandoned: Moment | undefined;
  for (const event of events) {
    const rule = TRANSITIONS[event.work];
    if (!rule.from.includes(stage) || rule.atBuilt && event.moment !== built) return failed(invalid);
    if (rule.refresh) maintained = event.moment;
    if (rule.abandon) abandoned ??= event.moment;
    if (rule.rebuild) {
      built = maintained = event.moment;
      abandoned = undefined;
    }
    stage = event.work;
  }
  return succeeded({ stage, built, maintained, abandoned });
}
