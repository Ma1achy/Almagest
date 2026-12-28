import type { Result } from '../../../../core/result';
import type { Bases } from './bases';
import type { RecordFault } from '../faults';
import type { DesignRecord } from '../form';
import { grown } from './grown';

export const lend = (record: DesignRecord, slot: string, from: string, fromSlot: string, bases: Bases): Result<DesignRecord, RecordFault> =>
  grown({ ...record.recipe, lent: [...record.recipe.lent.filter(l => l.slot !== slot), { slot, from, fromSlot }] }, bases);
