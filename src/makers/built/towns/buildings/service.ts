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
    switch (event.work) {
      case 'building':
        if (event.moment !== built || stage !== 'use') return failed(invalid);
        break;
      case 'use':
        if (stage !== 'building' && stage !== 'repair' && stage !== 'rebuilding') return failed(invalid);
        maintained = event.moment;
        break;
      case 'repair':
        if (stage !== 'use' && stage !== 'repair') return failed(invalid);
        maintained = event.moment;
        break;
      case 'ruin':
        abandoned ??= event.moment;
        break;
      case 'rebuilding':
        if (stage !== 'ruin') return failed(invalid);
        built = maintained = event.moment;
        abandoned = undefined;
        break;
    }
    stage = event.work;
  }
  return succeeded({ stage, built, maintained, abandoned });
}
