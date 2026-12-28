import { type FieldFault } from './service';
import { failed, succeeded, type Result } from '../../core/result';
import type { FieldPage } from './page';

type WorkerFault = { kind: 'worker' | 'field'; message: string };
export type FieldReply = Result<FieldPage, WorkerFault | FieldFault>;
export function fieldReply(data: { page?: FieldPage; error?: string }): Result<FieldPage, WorkerFault> {
  if (data.page) return succeeded(data.page);
  return failed({ kind: 'field', message: data.error ?? 'The search sent no field page' });
}
