import { jobKey, type JobSource } from '../jobs/queue';
import type { AnyKind } from './kind';
import type { Quat } from '../../../core/physics/matter/types';
import type { Skeleton } from '../../../makers/shared/skeleton/index';

export interface Growing<R, P> { of(r: R, piece?: P): { from: object; size: number; turn: Quat } | null; grow(from: object): Skeleton }

export interface GrowAsk { kind: string; from: object }
export const growing = (kinds: readonly AnyKind[]): JobSource => ({
  id: 'grow',
  jobs: { skeleton: { estimateMs: 500, run: ({ kind, from }: GrowAsk) => kinds.find(k => k.id === kind)!.grows!.grow(from) } } });
export const growAsk = (kind: AnyKind, from: object): GrowAsk => ({ kind: kind.with ?? kind.id, from });
export const growKey = (source: JobSource, ask: GrowAsk) => jobKey(source, 'skeleton', ask);
